// What staff can do about a courier (DLV-010, 09 §4): look an unanswered request up again, or ask for a new courier.
// Never two at once: while any attempt is unknown or on its way, asking again is refused.
import { AppError } from "@maple/contracts";
import type { PoolClient } from "pg";
import { externalIdFor } from "../delivery/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { addOrderEvent, safetyStopped } from "../payments/index.ts";
import type { AdminActor } from "./adminAccess.ts";

const COOKING: readonly string[] = ["ACCEPTED", "PREPARING", "READY"];

/** Same delivery number, so the worker looks first and can only find the same courier. */
export async function requeryDelivery(tx: PoolClient, orderId: string, now: Date): Promise<void> {
  await tx.query("SELECT 1 FROM orders WHERE id = $1 FOR UPDATE", [orderId]);
  await tx.query(
    "UPDATE outbox SET status = 'PENDING', available_at = $2, last_error = NULL WHERE aggregate_id = $1 AND topic IN ('delivery.create','delivery.cancel') AND status IN ('DEAD','UNKNOWN')", [orderId, now]);
  await tx.query("UPDATE deliveries SET polled_at = NULL, version = version + 1 WHERE order_id = $1 AND status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED')", [orderId]);
}

export async function redispatch(tx: PoolClient, actor: AdminActor, orderId: string, now: Date): Promise<number> {
  const o = (await tx.query<{ store_id: string; fulfillment_status: string; payment_status: string; delivery_mode: string | null }>(
    "SELECT store_id, fulfillment_status, payment_status, delivery_mode FROM orders WHERE id = $1 FOR UPDATE", [orderId])).rows[0];
  if (!o) throw new AppError("NOT_FOUND", "Order not found");
  if (o.delivery_mode !== "PLATFORM_COURIER_API" || o.payment_status !== "CAPTURED" || !COOKING.includes(o.fulfillment_status)) {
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
  await addOrderEvent(tx, { orderId, type: "delivery.redispatch", dimension: "NOTE", data: { attempt }, now, actor: { kind: "ADMIN", id: actor.userId } });
  return attempt;
}
