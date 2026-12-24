// delivery.create {order_id, attempt} (05 §4.1, §4.4). Only for captured courier-delivery orders. The attempt row is
// written as UNKNOWN before the provider call, so a crash or timeout leaves a row that says "may exist": the retry
// looks it up by external id first and creates again with the SAME id only when the provider proves it absent.
// Never a second attempt while one is active (deliveries_one_active + the order row lock).
import type { CourierProvider, DeliveryCreateRequest, DeliverySnapshot } from "@maple/adapters";
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { addOrderEvent, inSystemTx, openException, safetyStopped } from "../payments/index.ts";
import { applyDeliverySnapshot } from "./applySnapshot.ts";
import { deliveryErrorKind, externalIdFor, lockAttempt, lockAttemptOf, type DeliveryDeps, type DeliveryRow } from "./deliveryDeps.ts";
import { loadDispatchPricing, priceForDispatch, type DispatchPricing, type RefusedPrice } from "./dispatchPrice.ts";
import { loadDispatchRequest } from "./dispatchRequest.ts";
import { withProviderTimeout } from "./providerTimeout.ts";

type Prepared =
  | { readonly skip: string }
  | { readonly row: DeliveryRow; readonly req: DeliveryCreateRequest; readonly lookup: boolean; readonly stopped: boolean; readonly pricing: DispatchPricing };

const stopException = (tx: PoolClient, orderId: string, storeId: string, attempt: number, now: Date) => openException(tx, {
  orderId, storeId, type: "SAFETY_STOP", severity: "P1", slaMinutes: 10, details: { reason: "courier_not_booked", attempt, fulfillment: "DELIVERY" }, now,
});

async function prepare(tx: PoolClient, deps: DeliveryDeps, provider: CourierProvider, orderId: string, attempt: number): Promise<Prepared> {
  const now = deps.clock.now();
  const { rows } = await tx.query<{ store_id: string; fulfillment_type: string; delivery_mode: string | null; payment_status: string; fulfillment_status: string; refund_status: string; tip_cents: string }>(
    "SELECT store_id, fulfillment_type, delivery_mode, payment_status, fulfillment_status, refund_status, tip_cents::text FROM orders WHERE id = $1 FOR UPDATE", [orderId]);
  const o = rows[0];
  if (!o) return { skip: "order not found" };
  if (o.fulfillment_type !== "DELIVERY" || o.delivery_mode !== "PLATFORM_COURIER_API") return { skip: "not a courier order" };
  if (o.payment_status !== "CAPTURED") return { skip: "payment not captured" }; // DLV: never a courier before capture
  if (o.refund_status === "FULL") return { skip: "fully refunded" }; // nobody paid for this trip any more
  if (!["ACCEPTED", "PREPARING", "READY"].includes(o.fulfillment_status)) return { skip: `order is ${o.fulfillment_status}` };
  const externalId = externalIdFor(orderId, attempt);
  const mine = await lockAttemptOf(tx, orderId, attempt);
  if (mine && mine.status !== "UNKNOWN") return { skip: "already dispatched" };
  if (!mine) {
    const active = await tx.query("SELECT 1 FROM deliveries WHERE order_id = $1 AND status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED')", [orderId]);
    if (active.rowCount) return { skip: "another attempt is active" };
  }
  // EC-243: food from a stopped kitchen gets no courier. An earlier request that may have worked is still looked up below.
  const stopped = await safetyStopped(tx, o.store_id);
  if (stopped && !mine) {
    await stopException(tx, orderId, o.store_id, attempt, now);
    return { skip: "store is stopped for food safety" };
  }
  const req = await loadDispatchRequest(tx, deps.piiKey, orderId, externalId, now);
  if (!req) {
    await openException(tx, { orderId, storeId: o.store_id, type: "DELIVERY_NO_COURIER", severity: "P1", slaMinutes: 10, details: { reason: "missing_dropoff" }, now });
    return { skip: "no drop-off address or phone" };
  }
  const pricing = await loadDispatchPricing(tx, orderId, req, provider, now);
  if (mine) return { row: mine, req, lookup: true, stopped, pricing };
  const id = uuidv7();
  await tx.query(
    `INSERT INTO deliveries (id, order_id, attempt, provider, external_delivery_id, status, tip_cents, pickup_ready_at, created_at)
     VALUES ($1, $2, $3, $4, $5, 'UNKNOWN', $6, $7, $8)`, [id, orderId, attempt, provider, externalId, o.tip_cents, req.pickupReadyAt, now]);
  await addOrderEvent(tx, { orderId, type: "delivery.requested", dimension: "NOTE", data: { attempt }, now });
  return { row: { id, order_id: orderId, store_id: o.store_id, attempt, status: "UNKNOWN", external_delivery_id: externalId }, req, lookup: false, stopped, pricing };
}

async function settle(deps: DeliveryDeps, rowId: string, apply: (tx: PoolClient, row: DeliveryRow) => Promise<void>): Promise<void> {
  await inSystemTx(deps.pool, async (tx) => {
    const row = await lockAttempt(tx, rowId);
    if (row) await apply(tx, row);
  });
}

export async function dispatchDelivery(deps: DeliveryDeps, row: OutboxRow): Promise<Outcome> {
  const adapter = deps.delivery;
  if (!adapter) return { kind: "DEAD", error: "no delivery provider configured" };
  const orderId = String(row.payload["order_id"]);
  const attempt = Number(row.payload["attempt"] ?? 1);
  const p = await inSystemTx(deps.pool, (tx) => prepare(tx, deps, adapter.provider, orderId, attempt));
  if ("skip" in p) {
    deps.logger.info("delivery.dispatch_skipped", { order_id: orderId, attempt, reason: p.skip });
    return { kind: "DONE" };
  }
  let snap: DeliverySnapshot;
  let absorbed = 0n;
  try {
    const found = p.lookup ? await withProviderTimeout(adapter.get(p.row.external_delivery_id)) : null;
    if (found) {
      snap = found;
    } else if (p.stopped) {
      return await endForStop(deps, p.row.id, orderId, attempt); // the provider never had it: now it never will
    } else {
      const price = await priceForDispatch(adapter, p.pricing, attempt, deps.clock.now()); // EC-121, before any create
      if (!price.ok) return await refusePrice(deps, p.row.id, orderId, attempt, price.reason);
      absorbed = price.absorbedCents;
      snap = await withProviderTimeout(adapter.create({ ...p.req, quoteId: price.quoteId }));
    }
  } catch (error) {
    const kind = deliveryErrorKind(error);
    if (kind === null) throw error;
    if (kind !== "REJECTED") return { kind: "RETRY", error: kind }; // row stays UNKNOWN: next run looks it up first
    const now = deps.clock.now();
    await settle(deps, p.row.id, async (tx, d) => {
      await tx.query("UPDATE deliveries SET status = 'FAILED', failure_reason = 'PROVIDER_REJECTED', version = version + 1 WHERE id = $1", [d.id]);
      await openException(tx, { orderId, storeId: d.store_id, type: "DELIVERY_NO_COURIER", severity: "P1", slaMinutes: 10, details: { attempt, reason: "provider_rejected" }, now });
    });
    return { kind: "DONE" };
  }
  await settle(deps, p.row.id, async (tx, d) => {
    if (absorbed > 0n) await tx.query("UPDATE deliveries SET platform_absorbed_cents = $2::bigint, version = version + 1 WHERE id = $1", [d.id, absorbed.toString()]);
    await applyDeliverySnapshot(tx, d, snap, deps.clock.now());
  });
  return { kind: "DONE" };
}

async function endForStop(deps: DeliveryDeps, rowId: string, orderId: string, attempt: number): Promise<Outcome> {
  const now = deps.clock.now();
  await settle(deps, rowId, async (tx, d) => {
    await tx.query("UPDATE deliveries SET status = 'FAILED', failure_reason = 'SAFETY_STOP', cancel_reason = 'OTHER', version = version + 1 WHERE id = $1", [d.id]);
    await stopException(tx, orderId, d.store_id, attempt, now);
  });
  return { kind: "DONE" };
}

/** No acceptable price: a quote failure is retried (the row stays UNKNOWN, nothing was created). Anything else ends this
 * attempt with DELIVERY_NO_COURIER for ops (DLV-012): a fee more than $1.00 above what the customer paid, an unpriced
 * order, another provider's quote, or a provider switched off. Nothing was charged and no courier was asked. */
const FAILURE: Readonly<Record<Exclude<RefusedPrice, "no_quote">, string>> = {
  price_drift: "PRICE_DRIFT", unpriced: "UNPRICED", provider_mismatch: "PROVIDER_MISMATCH", provider_off: "PROVIDER_OFF",
};

async function refusePrice(deps: DeliveryDeps, rowId: string, orderId: string, attempt: number, reason: RefusedPrice): Promise<Outcome> {
  if (reason === "no_quote") return { kind: "RETRY", error: "quote_unavailable" };
  const now = deps.clock.now();
  await settle(deps, rowId, async (tx, d) => {
    await tx.query("UPDATE deliveries SET status = 'FAILED', failure_reason = $2, cancel_reason = 'NO_COURIER', version = version + 1 WHERE id = $1", [d.id, FAILURE[reason]]);
    await openException(tx, { orderId, storeId: d.store_id, type: "DELIVERY_NO_COURIER", severity: "P1", slaMinutes: 10, details: { attempt, reason }, now });
  });
  deps.logger.info("delivery.dispatch_refused", { order_id: orderId, attempt, reason });
  return { kind: "DONE" };
}
