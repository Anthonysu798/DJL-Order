// Staff close a delivery their driver could not (dead phone, or back with the food), so no order stays "on the way"
// forever. Delivered this way is flagged like a hand-over without the code; not delivered goes to support, who decide
// about the refund (09 §4).
import { AppError, type BoardOrder } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import type { MerchantActor } from "../access/index.ts";
import { moveOrder } from "../delivery/index.ts";
import { onOrder, readBack, type BoardDeps } from "../merchantOrders/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { DRIVER_LINK_AFTER_MS } from "./driverToken.ts";

export async function closeDelivery(
  deps: BoardDeps, actor: MerchantActor, input: { orderId: string; expectedVersion: number; result: "DELIVERED" | "NOT_DELIVERED" },
): Promise<BoardOrder> {
  return onOrder(deps, actor, input.orderId, { minimum: "STAFF", expectedVersion: input.expectedVersion }, async (ctx) => {
    const { tx, order, now } = ctx;
    const active = (await tx.query<{ id: string }>(
      "SELECT id FROM deliveries WHERE order_id = $1 AND provider = 'MERCHANT' AND status IN ('PICKED_UP','AT_DROPOFF') FOR UPDATE", [order.id])).rows[0];
    if (!active || order.fulfillment_status !== "OUT_FOR_DELIVERY") throw new AppError("INVALID_TRANSITION", "Only an order that is out with your own driver can be closed here");
    const done = input.result === "DELIVERED";
    await tx.query(
      `UPDATE deliveries SET status = $2, delivered_at = CASE WHEN $2 = 'DELIVERED' THEN $3::timestamptz END, failure_reason = $4, proof = $5,
         driver_token_expires_at = $6, version = version + 1 WHERE id = $1`,
      [active.id, done ? "DELIVERED" : "FAILED", now, done ? null : "CLOSED_BY_STORE", done ? JSON.stringify({ type: "STAFF", verified: false }) : null,
        new Date(now.getTime() + DRIVER_LINK_AFTER_MS)]);
    await moveOrder(tx, { orderId: order.id, from: order.fulfillment_status, to: done ? "DELIVERED" : "DELIVERY_FAILED", now, own: true,
      actor: { kind: "MERCHANT", id: actor.userId }, data: { via: "STAFF", flagged: true } });
    if (!done) {
      const caseId = uuidv7(now.getTime());
      await tx.query(
        `INSERT INTO support_cases (id, order_id, user_id, store_id, category, priority, status, channel, description, created_at)
         VALUES ($1, $2, NULL, $3, 'NOT_DELIVERED', 'HIGH', 'OPEN', 'BOARD', 'The restaurant marked this order as not delivered', $4)`, [caseId, order.id, order.store_id, now]);
      await enqueueEffect(tx, { topic: "support.case", aggregateId: order.id, effectKey: `support.case:${caseId}`, payload: { case_id: caseId } });
    }
    return readBack(ctx);
  });
}
