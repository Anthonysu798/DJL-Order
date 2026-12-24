// A new courier for an order that has none (05 §6.1, DLV-010): asked by staff, or by DJL Order when a food-safety stop is
// lifted. Never two at once: while any attempt is unknown or on its way, asking again is refused.
import { AppError } from "@maple/contracts";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { addOrderEvent, safetyStopped, type EventActor } from "../payments/index.ts";
import { externalIdFor } from "./deliveryDeps.ts";

const COOKING: readonly string[] = ["ACCEPTED", "PREPARING", "READY"];

export async function askCourierAgain(tx: PoolClient, orderId: string, now: Date, actor?: EventActor): Promise<number> {
  const o = (await tx.query<{ store_id: string; fulfillment_status: string; payment_status: string; refund_status: string; delivery_mode: string | null }>(
    "SELECT store_id, fulfillment_status, payment_status, refund_status, delivery_mode FROM orders WHERE id = $1 FOR UPDATE", [orderId])).rows[0];
  if (!o) throw new AppError("NOT_FOUND", "Order not found");
  if (o.delivery_mode !== "PLATFORM_COURIER_API" || o.payment_status !== "CAPTURED" || o.refund_status === "FULL" || !COOKING.includes(o.fulfillment_status)) {
    throw new AppError("INVALID_TRANSITION", "This order can't be given a new courier", { status: o.fulfillment_status });
  }
  if (await safetyStopped(tx, o.store_id)) throw new AppError("INVALID_TRANSITION", "The restaurant is still stopped for food safety", { reason: "SAFETY_STOP" });
  const { rows } = await tx.query<{ attempt: number; status: string }>("SELECT attempt, status FROM deliveries WHERE order_id = $1 ORDER BY attempt FOR UPDATE", [orderId]);
  const waiting = await tx.query("SELECT 1 FROM outbox WHERE aggregate_id = $1 AND topic = 'delivery.create' AND status <> 'DONE'", [orderId]);
  if (waiting.rowCount || rows.some((d) => d.status === "UNKNOWN")) {
    throw new AppError("DELIVERY_OUTCOME_UNKNOWN", "An earlier courier request may have worked. Look it up first.");
  }
  if (rows.some((d) => !["DELIVERED", "CANCELED", "FAILED", "RETURNED"].includes(d.status))) throw new AppError("INVALID_TRANSITION", "A courier is already on this order");
  // A request skipped before it reached a courier (food-safety stop) left no delivery, only its used-up key: count both.
  const asked = await tx.query<{ n: number | null }>("SELECT max((payload->>'attempt')::int) AS n FROM outbox WHERE aggregate_id = $1 AND topic = 'delivery.create'", [orderId]);
  const attempt = Math.max(rows.at(-1)?.attempt ?? 0, asked.rows[0]?.n ?? 0) + 1;
  await enqueueEffect(tx, { topic: "delivery.create", aggregateId: orderId, effectKey: externalIdFor(orderId, attempt), payload: { order_id: orderId, attempt }, availableAt: now });
  await addOrderEvent(tx, { orderId, type: "delivery.redispatch", dimension: "NOTE", data: { attempt }, now, ...(actor ? { actor } : {}) });
  return attempt;
}
