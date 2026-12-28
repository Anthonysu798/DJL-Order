// May this store sell right now? Asked again at the moments that matter after the customer pressed Pay: when the bank holds
// the money, when the kitchen accepts, when a courier or driver is sent (EC-242, EC-243, EC-245).
// The store row is locked in share mode first. Starting a stop takes the same row for itself, so one of the two goes first:
// either the order exists and the stop sees it, or the stop exists and the order is never made. Callers already hold the
// order (or the checkout), and a stop never locks an order while it holds the store, so the two can't deadlock.
import { isOpenAt, transitionOrder, type OrderStatus } from "@maple/domain";
import { AppError } from "@maple/contracts";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { loadSchedule } from "../storeHours/index.ts";
import { addOrderEvent } from "./systemDeps.ts";

export type SaleStop = "SAFETY_STOP" | "AREA_CLOSED" | "PERMIT" | "CLOSED";

const holdStore = (tx: PoolClient, storeId: string) => tx.query("SELECT 1 FROM stores WHERE id = $1 FOR SHARE", [storeId]);

/** Why no new order may be made here, or null. The reviewers' test store has no place or licence of its own. The licence is
 *  judged at `tappedPayAt`: an order paid at 23:59 on its last day is good, however long the bank took (EC-245). */
export async function saleStopped(tx: PoolClient, storeId: string, tappedPayAt: Date): Promise<SaleStop | null> {
  await holdStore(tx, storeId);
  const { rows } = await tx.query<{ stopped: boolean; open: boolean; permit: boolean }>(
    `SELECT store_safety_stopped(s.id) AS stopped, (s.review_only OR place_open(s.province, s.city_key)) AS open,
       (s.review_only OR store_permit_valid(s.id, 'FOOD_PREMISES', $2)) AS permit FROM stores s WHERE s.id = $1`, [storeId, tappedPayAt]);
  const s = rows[0];
  if (!s || s.stopped) return "SAFETY_STOP";
  return !s.open ? "AREA_CLOSED" : !s.permit ? "PERMIT" : null;
}

/** The price is good until shortly before closing, but the payment page takes a card for half an hour (04 §3). A hold that
 *  arrives once the doors are shut would only ring in an empty kitchen, expire, and count as a missed order. */
export async function closedNow(tx: PoolClient, storeId: string, service: "PICKUP" | "DELIVERY", now: Date): Promise<boolean> {
  const { rows } = await tx.query<{ timezone: string; review_only: boolean }>("SELECT timezone, review_only FROM stores WHERE id = $1", [storeId]);
  const s = rows[0];
  return s !== undefined && !s.review_only && !isOpenAt(await loadSchedule(tx, storeId, s.timezone), now, service);
}

/** Orders that exist finish even when the place closes or the licence runs out; only a food-safety stop holds them up. */
export async function safetyStopped(tx: PoolClient, storeId: string): Promise<boolean> {
  await holdStore(tx, storeId);
  return (await tx.query<{ stopped: boolean }>("SELECT store_safety_stopped($1) AS stopped", [storeId])).rows[0]?.stopped ?? false;
}

/** EC-243: during a stop no food leaves the kitchen. Caller holds the order. Canceling and refunding stay possible, and
 *  food a driver already has carries on. */
export async function assertFoodMayLeave(tx: PoolClient, storeId: string): Promise<void> {
  if (await safetyStopped(tx, storeId)) throw new AppError("INVALID_TRANSITION", "Don't hand this order over. Orders are stopped here.", { reason: "SAFETY_STOP" });
}

export interface WaitingOrder {
  readonly id: string; readonly fulfillment_status: OrderStatus; readonly fulfillment_type: "PICKUP" | "DELIVERY";
  readonly accept_deadline_at: Date; readonly payment_status: string;
}

/** EC-243: an order nobody accepted yet at a stopped store. Caller holds the order. Same void key as every other release. */
export async function cancelForStop(tx: PoolClient, o: WaitingOrder, now: Date): Promise<void> {
  const next = transitionOrder({
    from: o.fulfillment_status, to: "CANCELED", actor: "SYSTEM", fulfillment: o.fulfillment_type, now,
    acceptDeadlineAt: o.accept_deadline_at, paymentAuthorized: o.payment_status === "AUTHORIZED",
  });
  await tx.query("UPDATE orders SET fulfillment_status = $2, canceled_at = $3, cancel_reason = 'STORE_CLOSED', version = version + 1 WHERE id = $1", [o.id, next.status, now]);
  await addOrderEvent(tx, { orderId: o.id, type: "order.canceled", dimension: "FULFILLMENT", from: o.fulfillment_status, to: next.status, now, data: { why: "SAFETY_STOP" } });
  if (next.effects.includes("VOID_PAYMENT")) {
    await enqueueEffect(tx, { topic: "payment.void", aggregateId: o.id, effectKey: `void:${o.id}`, payload: { order_id: o.id, reason: "SAFETY_STOP" }, availableAt: now });
  }
  // "The restaurant could not take your order. You were not charged": true, and it doesn't alarm anyone who ate nothing.
  await enqueueEffect(tx, { topic: "notify.send", aggregateId: o.id, effectKey: `notify:${o.id}:order.rejected`, payload: { order_id: o.id, audience: "CUSTOMER", template: "order.rejected" }, availableAt: now });
}
