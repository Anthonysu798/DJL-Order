// Moves an order along with its delivery, whoever carries it (01 §4.1): courier updates, the restaurant's driver, or
// staff closing a delivery for them. The customer hears about each step once (05 §7).
import { transitionOrder, type Actor, type OrderStatus } from "@maple/domain";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { addOrderEvent, type EventActor } from "../payments/index.ts";

export interface DeliveryMove {
  readonly orderId: string; readonly from: OrderStatus; readonly to: "OUT_FOR_DELIVERY" | "DELIVERED" | "DELIVERY_FAILED"; readonly now: Date;
  /** The restaurant's own driver: the customer needs the drop-off code in the message. */
  readonly own: boolean;
  readonly by?: Actor; readonly actor?: EventActor; readonly data?: Record<string, unknown>;
}

const TEMPLATE = { OUT_FOR_DELIVERY: "order.out_for_delivery", DELIVERED: "order.delivered", DELIVERY_FAILED: "order.delivery_failed" } as const;

/** Caller holds the order row lock. */
export async function moveOrder(tx: PoolClient, m: DeliveryMove): Promise<void> {
  transitionOrder({ from: m.from, to: m.to, actor: m.by ?? "COURIER", fulfillment: "DELIVERY", now: m.now, acceptDeadlineAt: m.now, paymentAuthorized: true });
  await tx.query(
    "UPDATE orders SET fulfillment_status = $2, delivered_at = CASE WHEN $2 = 'DELIVERED' THEN $3 ELSE delivered_at END, version = version + 1 WHERE id = $1",
    [m.orderId, m.to, m.now]);
  await addOrderEvent(tx, {
    orderId: m.orderId, type: `order.${m.to.toLowerCase()}`, dimension: "FULFILLMENT", from: m.from, to: m.to, now: m.now,
    ...(m.data ? { data: m.data } : {}), ...(m.actor ? { actor: m.actor } : {}),
  });
  const template = m.to === "OUT_FOR_DELIVERY" && m.own ? "order.out_for_delivery_code" : TEMPLATE[m.to];
  await enqueueEffect(tx, {
    topic: "notify.send", aggregateId: m.orderId, effectKey: `notify:${m.orderId}:${template}`,
    payload: { order_id: m.orderId, audience: "CUSTOMER", template }, availableAt: m.now,
  });
}
