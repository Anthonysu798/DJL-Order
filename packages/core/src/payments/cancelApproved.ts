// order.cancel_approved {order_id, why, by_kind, by_id}: an accepted order that will not be made (EC-163, 08 §4.4, 09 §1).
// The customer asked and the restaurant agreed, the restaurant can't make it, or staff canceled it. The worker cancels
// the order, calls off the courier or driver and gives the money back: a refund of everything not yet refunded and all of DJL Order's
// fee when captured, a void when the capture failed. While the capture is still in flight it waits, so a refund can
// never race a capture. One transaction: the order is never canceled without its refund.
import { transitionOrder, type OrderStatus } from "@maple/domain";
import type { PoolClient } from "pg";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { createRefund, leftToRefund, lockLedger } from "./createRefund.ts";
import { addOrderEvent, inSystemTx, type EventActor, type SystemPaymentsDeps } from "./systemDeps.ts";

/** Stored as orders.cancel_reason. */
export type CancelWhy = "CUSTOMER_REQUEST" | "ITEM_UNAVAILABLE" | "STORE_CLOSED" | "SUPPORT" | "DELIVERY_UNAVAILABLE" | "OTHER";
const WHY: readonly string[] = ["CUSTOMER_REQUEST", "ITEM_UNAVAILABLE", "STORE_CLOSED", "SUPPORT", "DELIVERY_UNAVAILABLE", "OTHER"] satisfies CancelWhy[];
export const CANCELABLE_AFTER_ACCEPT: readonly OrderStatus[] = ["ACCEPTED", "PREPARING", "READY"];

export interface CancelOrder { readonly orderId: string; readonly why: CancelWhy; readonly by: { readonly kind: "MERCHANT" | "ADMIN" | "CUSTOMER"; readonly id: string | null }; readonly now: Date }

/** Queued with the decision; the first decision on an order wins. */
export async function queueCancel(tx: PoolClient, c: CancelOrder): Promise<boolean> {
  return enqueueEffect(tx, {
    topic: "order.cancel_approved", aggregateId: c.orderId, effectKey: `cancel-approved:${c.orderId}`, availableAt: c.now,
    payload: { order_id: c.orderId, why: c.why, by_kind: c.by.kind, by_id: c.by.id },
  });
}

interface Row { fulfillment_status: OrderStatus; fulfillment_type: "PICKUP" | "DELIVERY"; accept_deadline_at: Date; delivery: boolean }

async function cancel(tx: PoolClient, orderId: string, o: Row, why: CancelWhy, actor: EventActor, now: Date): Promise<void> {
  transitionOrder({
    from: o.fulfillment_status, to: "CANCELED", actor: "SUPPORT", fulfillment: o.fulfillment_type, now,
    acceptDeadlineAt: o.accept_deadline_at, paymentAuthorized: false, reason: why,
  });
  await tx.query("UPDATE orders SET fulfillment_status = 'CANCELED', canceled_at = $2, cancel_reason = $3, version = version + 1 WHERE id = $1", [orderId, now, why]);
  await addOrderEvent(tx, { orderId, type: "order.canceled", dimension: "FULFILLMENT", from: o.fulfillment_status, to: "CANCELED", now, actor, data: { why } });
  const template = why === "CUSTOMER_REQUEST" || why === "DELIVERY_UNAVAILABLE" ? "order.canceled_after_accept" : "order.canceled_by_restaurant";
  await enqueueEffect(tx, { topic: "notify.send", aggregateId: orderId, effectKey: `notify:${orderId}:${template}`, payload: { order_id: orderId, audience: "CUSTOMER", template }, availableAt: now });
  if (o.delivery) await enqueueEffect(tx, { topic: "delivery.cancel", aggregateId: orderId, effectKey: `delivery-cancel:${orderId}`, payload: { order_id: orderId }, availableAt: now });
}

const requesterOf = (a: EventActor): "SUPPORT" | "SYSTEM" | "MERCHANT" => (a.kind === "ADMIN" ? "SUPPORT" : a.kind === "CUSTOMER" ? "SYSTEM" : "MERCHANT");

/** A refund still waiting for a second person is replaced by the full one. */
async function dropWaitingRefund(tx: PoolClient, orderId: string, now: Date): Promise<void> {
  const { rows } = await tx.query<{ id: string }>("UPDATE refunds SET status = 'REJECTED', version = version + 1 WHERE order_id = $1 AND status = 'REQUESTED' RETURNING id", [orderId]);
  for (const r of rows) {
    await tx.query("UPDATE approval_requests SET status = 'EXPIRED', decided_at = $2 WHERE kind = 'REFUND' AND target_id = $1 AND status = 'PENDING'", [r.id, now]);
  }
}

export async function cancelApproved(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const orderId = String(row.payload["order_id"]);
  const why = (WHY.includes(String(row.payload["why"])) ? row.payload["why"] : "CUSTOMER_REQUEST") as CancelWhy;
  const by = row.payload["by_id"] ?? row.payload["approved_by"]; // approved_by: queued before 0027
  const kind = row.payload["by_kind"];
  const actor: EventActor = { kind: kind === "ADMIN" || kind === "CUSTOMER" ? kind : "MERCHANT", id: typeof by === "string" ? by : null };
  const now = deps.clock.now();
  return inSystemTx<Outcome>(deps.pool, async (tx) => {
    const o = (await tx.query<Row>(
      `SELECT o.fulfillment_status, o.fulfillment_type, o.accept_deadline_at,
         o.fulfillment_type = 'DELIVERY' AS delivery
       FROM orders o WHERE o.id = $1 FOR UPDATE`, [orderId])).rows[0];
    const l = o ? await lockLedger(tx, orderId) : null;
    if (!o || !l) return { kind: "DEAD", error: "order or payment missing" };
    if (["AUTHORIZED", "CAPTURE_PENDING", "UNKNOWN"].includes(l.status)) return { kind: "RETRY", error: "capture still pending" };
    if (o.fulfillment_status === "CANCELED") return { kind: "DONE" }; // the refund was written with the cancellation
    if (!CANCELABLE_AFTER_ACCEPT.includes(o.fulfillment_status)) return { kind: "DEAD", error: `order is ${o.fulfillment_status}; nothing canceled` };
    await cancel(tx, orderId, o, why, actor, now);
    await dropWaitingRefund(tx, orderId, now);
    // A disputed payment is never refunded (04 §7.2): the bank gives that money back.
    if (l.status === "CAPTURED" && leftToRefund(l) > 0n && !l.disputed) {
      await createRefund(tx, now, {
        orderId, want: { amountCents: leftToRefund(l) }, reason: "CANCELED_AFTER_CAPTURE", responsibility: why === "DELIVERY_UNAVAILABLE" ? "COURIER" : "CANCELED", actor, // EC-122: the food was made, so DJL Order pays; on the restaurant's own courier account only our fee goes back (04 §7.1)
        requestedBy: { kind: requesterOf(actor), id: actor.id },
      }, () => "NOW");
    }
    if (l.status === "CAPTURE_FAILED") {
      await enqueueEffect(tx, { topic: "payment.void", aggregateId: orderId, effectKey: `void:${orderId}`, payload: { order_id: orderId, reason: "CUSTOMER_REQUEST" }, availableAt: now });
    }
    return { kind: "DONE" };
  });
}
