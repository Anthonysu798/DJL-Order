// delivery.create {order_id, attempt, agreed_cents?} (05 §4.1, §4.4). Only for captured courier-delivery orders. The attempt
// row is written as UNKNOWN before the provider call (prepareDispatch.ts), so a crash or timeout leaves a row that says
// "may exist": the retry looks it up by external id first and creates again with the SAME id only when the provider proves
// it absent. Never a second attempt while one is active (deliveries_one_active + the order row lock).
import type { DeliverySnapshot } from "@maple/adapters";
import { MAX_ABSORBED_DRIFT_CENTS } from "@maple/domain";
import type { PoolClient } from "pg";
import { noteCourierRefusal } from "../couriers/index.ts";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { inSystemTx, openException } from "../payments/index.ts";
import { applyDeliverySnapshot } from "./applySnapshot.ts";
import { deliveryErrorKind, hintOf, lockAttempt, type DeliveryDeps, type DeliveryRow } from "./deliveryDeps.ts";
import { priceForDispatch, type DispatchPricing, type PriceDecision, type RefusedPrice } from "./dispatchPrice.ts";
import { aboutToSend, noCourier, prepareDispatch, stopException, type Prepared } from "./prepareDispatch.ts";
import { withProviderTimeout } from "./providerTimeout.ts";

type Ready = Extract<Prepared, { row: DeliveryRow }>;
type Adapter = NonNullable<Ready["adapter"]>;

async function settle(deps: DeliveryDeps, d: DeliveryRow, apply: (tx: PoolClient, row: DeliveryRow, now: Date) => Promise<void>): Promise<Outcome> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    const row = await lockAttempt(tx, d.id);
    if (row) await apply(tx, row, now);
  });
  return { kind: "DONE" };
}

/** Ends an attempt that is still open. If somebody else found the courier meanwhile, that stays. */
const settleOpen: typeof settle = (deps, d, apply) => settle(deps, d, async (tx, row, now) => { if (row.status === "UNKNOWN") await apply(tx, row, now); });

/** Nothing was booked and nothing will be under this id. */
const end = (tx: PoolClient, id: string, status: "FAILED" | "CANCELED", why: string, cancelReason: string | null) =>
  tx.query("UPDATE deliveries SET status = $2, failure_reason = $3, cancel_reason = COALESCE($4, cancel_reason), restaurant_extra_cents = 0, platform_absorbed_cents = 0, version = version + 1 WHERE id = $1", [id, status, why, cancelReason]);

const endForStop = (deps: DeliveryDeps, d: DeliveryRow) => settleOpen(deps, d, async (tx, row, now) => {
  await end(tx, row.id, "FAILED", "SAFETY_STOP", "OTHER");
  await stopException(tx, d.order_id, d.store_id, d.attempt, now);
});

/** No acceptable price: a quote failure is retried (the row stays UNKNOWN, nothing was created). Anything else ends this
 * attempt with DELIVERY_NO_COURIER for ops (DLV-012): a fee more than $1.00 above what the customer paid, an unpriced
 * order, another provider's quote, or a provider switched off. Nothing was charged and no courier was asked. */
const FAILURE: Readonly<Record<Exclude<RefusedPrice, "no_quote">, string>> = {
  price_drift: "PRICE_DRIFT", unpriced: "UNPRICED", provider_mismatch: "PROVIDER_MISMATCH", provider_off: "PROVIDER_OFF", account_off: "ACCOUNT_OFF",
};

async function refusePrice(deps: DeliveryDeps, d: DeliveryRow, reason: RefusedPrice, riseCents?: bigint): Promise<Outcome> {
  if (reason === "no_quote") return { kind: "RETRY", error: "quote_unavailable" };
  // The restaurant pays the courier itself, so it may say yes to a higher price (board: "Book anyway").
  const ask = d.billed_to === "RESTAURANT" && riseCents ? riseCents : null;
  deps.logger.info("delivery.dispatch_refused", { order_id: d.order_id, attempt: d.attempt, reason });
  return settleOpen(deps, d, async (tx, row, now) => {
    await end(tx, row.id, "FAILED", FAILURE[reason], "NO_COURIER");
    if (ask) await tx.query("UPDATE deliveries SET price_rise_cents = $2::bigint, version = version + 1 WHERE id = $1", [row.id, ask.toString()]);
    await noCourier(tx, d.order_id, d.store_id, { attempt: d.attempt, reason, ...(ask ? { price_rise_cents: Number(ask) } : {}) }, now);
  });
}

async function noPrice(deps: DeliveryDeps, d: DeliveryRow, adapter: Adapter, price: Extract<PriceDecision, { ok: false }>): Promise<Outcome> {
  if (d.courier_account_id && price.error && await noteCourierRefusal(deps, { accountId: d.courier_account_id, storeId: d.store_id, adapter, error: price.error })) {
    return refusePrice(deps, d, "account_off"); // EC-260
  }
  return refusePrice(deps, d, price.reason, price.riseCents);
}

/** What the restaurant's courier really costs above what the order paid. Uber's price is fixed by its quote, which was noted
 *  before sending; DoorDash's is known only now, so a difference nobody agreed to is for a person: the courier is coming. */
async function recordPrice(tx: PoolClient, d: DeliveryRow, p: DispatchPricing, snap: DeliverySnapshot, now: Date): Promise<void> {
  if (d.billed_to === "PLATFORM" || snap.costCents === null) return;
  const paid = p.paidProviderFeeCents ?? 0n;
  const extra = BigInt(snap.costCents) > paid ? BigInt(snap.costCents) - paid : 0n;
  await tx.query("UPDATE deliveries SET restaurant_extra_cents = $2::bigint, version = version + 1 WHERE id = $1", [d.id, extra.toString()]);
  if (extra > (p.agreedCents > MAX_ABSORBED_DRIFT_CENTS ? p.agreedCents : MAX_ABSORBED_DRIFT_CENTS)) {
    await openException(tx, { orderId: d.order_id, storeId: d.store_id, type: "DELIVERY_PRICE", severity: "P2", slaMinutes: 24 * 60, now,
      details: { attempt: d.attempt, provider: d.provider, paid_cents: Number(paid), cost_cents: snap.costCents, extra_cents: Number(extra) } });
  }
}

type Booked = { readonly snap: DeliverySnapshot } | { readonly outcome: Outcome };

async function book(deps: DeliveryDeps, p: Ready, adapter: Adapter): Promise<Booked> {
  const d = p.row;
  const found = p.lookup ? await withProviderTimeout(adapter.get(d.external_delivery_id, hintOf(d))) : null;
  if (found) return { snap: found };
  if (p.stopped) return { outcome: await endForStop(deps, d) }; // the provider never had it: now it never will
  const price = await priceForDispatch(adapter, p.pricing, d.attempt, deps.clock.now()); // EC-121, before any create
  if (!price.ok) return { outcome: await noPrice(deps, d, adapter, price) };
  const go = await inSystemTx(deps.pool, (tx) => aboutToSend(tx, d, price.absorbedCents, deps.clock.now()));
  if (go === "GONE") return { outcome: { kind: "DONE" } };
  if (go === "STOPPED") return { outcome: await endForStop(deps, d) };
  if (go === "ACCOUNT_OFF") return { outcome: await refusePrice(deps, d, "account_off") };
  if (go === "ORDER_ENDED") return { outcome: await settleOpen(deps, d, async (tx, row) => { await end(tx, row.id, "CANCELED", "NEVER_CREATED", null); }) };
  return { snap: await withProviderTimeout(adapter.create({ ...p.req, quoteId: price.quoteId })) };
}

export async function dispatchDelivery(deps: DeliveryDeps, row: OutboxRow): Promise<Outcome> {
  const orderId = String(row.payload["order_id"]);
  const attempt = Number(row.payload["attempt"] ?? 1);
  const agreed = row.payload["agreed_cents"];
  const p = await inSystemTx(deps.pool, (tx) => prepareDispatch(tx, deps, { orderId, attempt, agreedCents: typeof agreed === "number" && Number.isSafeInteger(agreed) && agreed > 0 ? BigInt(agreed) : 0n }));
  if ("dead" in p) return { kind: "DEAD", error: p.dead };
  if ("skip" in p) {
    deps.logger.info("delivery.dispatch_skipped", { order_id: orderId, attempt, reason: p.skip });
    return { kind: "DONE" };
  }
  const { adapter } = p;
  if (!adapter) return { kind: "RETRY", error: "courier account can't be opened" }; // it may exist there: the poller tells staff
  try {
    const b = await book(deps, p, adapter);
    if ("outcome" in b) return b.outcome;
    return await settle(deps, p.row, async (tx, d, now) => {
      await recordPrice(tx, d, p.pricing, b.snap, now);
      await applyDeliverySnapshot(tx, d, b.snap, now);
    });
  } catch (error) {
    const kind = deliveryErrorKind(error);
    if (kind === null) throw error;
    if (kind !== "REJECTED") return { kind: "RETRY", error: kind }; // row stays UNKNOWN: next run looks it up first
    const { courier_account_id: accountId, store_id: storeId } = p.row;
    const closed = accountId !== null && await noteCourierRefusal(deps, { accountId, storeId, adapter, error });
    return settleOpen(deps, p.row, async (tx, d, now) => {
      await end(tx, d.id, "FAILED", closed ? "ACCOUNT_OFF" : "PROVIDER_REJECTED", null);
      await noCourier(tx, orderId, d.store_id, { attempt, reason: closed ? "account_off" : "provider_rejected" }, now);
    });
  }
}
