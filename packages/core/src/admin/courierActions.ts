// What staff can do about a courier (DLV-010, 09 §4): look an unanswered request up again, or ask for a new courier.
import type { PoolClient } from "pg";
import { askCourierAgain } from "../delivery/index.ts";
import type { AdminActor } from "./adminAccess.ts";

/** Same delivery number, so the worker looks first and can only find the same courier. */
export async function requeryDelivery(tx: PoolClient, orderId: string, now: Date): Promise<void> {
  await tx.query("SELECT 1 FROM orders WHERE id = $1 FOR UPDATE", [orderId]);
  await tx.query(
    "UPDATE outbox SET status = 'PENDING', attempts = 0, available_at = $2, last_error = NULL WHERE aggregate_id = $1 AND topic IN ('delivery.create','delivery.cancel') AND status IN ('DEAD','UNKNOWN')", [orderId, now]);
  await tx.query("UPDATE deliveries SET polled_at = NULL, version = version + 1 WHERE order_id = $1 AND status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED')", [orderId]);
}

export const redispatch = (tx: PoolClient, actor: AdminActor, orderId: string, now: Date): Promise<number> =>
  askCourierAgain(tx, orderId, now, { kind: "ADMIN", id: actor.userId });
