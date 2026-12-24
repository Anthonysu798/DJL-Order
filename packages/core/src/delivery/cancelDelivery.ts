// delivery.cancel {order_id} (05 §6.6): the order was canceled, so the courier is called off. The provider is asked
// first what it knows (an attempt may exist that we never heard back about). Already picked up, or no clear answer:
// the food is on the road for a canceled order, so a person is told.
import type { DeliverySnapshot } from "@maple/adapters";
import { isActiveDelivery, type DeliveryStatus } from "@maple/domain";
import { enqueueEffect, type Outcome, type OutboxRow } from "../outbox/index.ts";
import { inSystemTx, openException } from "../payments/index.ts";
import { applyDeliverySnapshot } from "./applySnapshot.ts";
import { courierOf, deliveryErrorKind, DELIVERY_COLUMNS, hintOf, lockAttempt, type DeliveryDeps, type DeliveryRow } from "./deliveryDeps.ts";
import { withProviderTimeout } from "./providerTimeout.ts";

/** A create call may still be on its way to the provider: "no such delivery" proves nothing until it must have ended. */
const CREATE_SETTLES_MS = 2 * 60_000;
const LEFT_THE_KITCHEN: readonly string[] = ["PICKED_UP", "AT_DROPOFF"];

async function save(deps: DeliveryDeps, d: DeliveryRow, snap: DeliverySnapshot | null, refused: boolean): Promise<void> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    const locked = await lockAttempt(tx, d.id);
    if (!locked) return;
    if (snap) await applyDeliverySnapshot(tx, locked, snap, now);
    else if (isActiveDelivery(locked.status as DeliveryStatus)) {
      await tx.query("UPDATE deliveries SET status = 'CANCELED', failure_reason = 'NEVER_CREATED', version = version + 1 WHERE id = $1", [d.id]);
    }
    if (refused) {
      await openException(tx, { orderId: d.order_id, storeId: d.store_id, type: "DELIVERY_FAILED", severity: "P1", slaMinutes: 15, details: { attempt: d.attempt, order_canceled: true }, now });
    }
  });
}

/** The restaurant's own driver: nothing to ask a provider. Not picked up yet → canceled, link dead, driver told. Already
 *  on the road for a canceled order → a person decides. */
async function callOffDriver(deps: DeliveryDeps, d: DeliveryRow & { readonly driver_id: string | null }): Promise<void> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    const locked = await lockAttempt(tx, d.id);
    if (!locked || !isActiveDelivery(locked.status as DeliveryStatus)) return;
    if (LEFT_THE_KITCHEN.includes(locked.status)) {
      await openException(tx, { orderId: d.order_id, storeId: d.store_id, type: "DELIVERY_FAILED", severity: "P1", slaMinutes: 15, details: { attempt: d.attempt, order_canceled: true }, now });
      return;
    }
    await tx.query(
      "UPDATE deliveries SET status = 'CANCELED', failure_reason = 'ORDER_CANCELED', driver_token_expires_at = $2::timestamptz + interval '1 hour', version = version + 1 WHERE id = $1", [d.id, now]);
    if (d.driver_id) {
      await enqueueEffect(tx, { topic: "driver.notify", aggregateId: d.order_id, effectKey: `driver-off:canceled:${d.id}`, payload: { kind: "OFF", delivery_id: d.id, driver_id: d.driver_id }, availableAt: now });
    }
  });
}

export async function cancelDelivery(deps: DeliveryDeps, row: OutboxRow): Promise<Outcome> {
  const { rows } = await deps.pool.query<DeliveryRow & { readonly driver_id: string | null }>(
    `SELECT ${DELIVERY_COLUMNS}, d.driver_id FROM deliveries d JOIN orders o ON o.id = d.order_id
     WHERE d.order_id = $1 AND o.fulfillment_status = 'CANCELED' AND d.status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED')`, [String(row.payload["order_id"])]);
  const d = rows[0];
  if (!d) return { kind: "DONE" }; // no courier was asked, or it already ended
  if (d.provider === "MERCHANT") {
    await callOffDriver(deps, d);
    return { kind: "DONE" };
  }
  const adapter = await courierOf(deps, d);
  if (!adapter) return { kind: "DEAD", error: "no delivery provider configured" };
  const hint = hintOf(d);
  try {
    const known = await withProviderTimeout(adapter.get(d.external_delivery_id, hint));
    if (!known && deps.clock.now().getTime() - d.requested_at.getTime() < CREATE_SETTLES_MS) return { kind: "RETRY", error: "dispatch may be in flight" };
    if (!known) { await save(deps, d, null, false); return { kind: "DONE" }; }
    if (!isActiveDelivery(known.status)) { await save(deps, d, known, false); return { kind: "DONE" }; }
    if (LEFT_THE_KITCHEN.includes(known.status)) { await save(deps, d, known, true); return { kind: "DONE" }; }
    await save(deps, d, await withProviderTimeout(adapter.cancel(d.external_delivery_id, "order_canceled", { ...hint, providerDeliveryId: known.providerDeliveryId })), false);
    return { kind: "DONE" };
  } catch (error) {
    const kind = deliveryErrorKind(error);
    if (kind === null) throw error;
    if (kind !== "REJECTED") return { kind: "RETRY", error: kind }; // looked up again before the next try
    const last = await withProviderTimeout(adapter.get(d.external_delivery_id, hint));
    await save(deps, d, last, last !== null && isActiveDelivery(last.status));
    return { kind: "DONE" };
  }
}
