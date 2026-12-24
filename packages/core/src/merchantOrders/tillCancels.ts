// "Cancel it in your POS too" on the board (02 §10.9): orders that are off, but whose ticket DJL Order couldn't take back.
// They have left the lanes, so they are listed on their own until somebody at the restaurant says it is done, the till says
// so itself, or a day has passed.
import { AppError, type TillCancel } from "@maple/contracts";
import type { PoolClient } from "pg";
import type { MerchantActor } from "../access/index.ts";
import { onOrder, orderEvent, type BoardDeps } from "./orderAction.ts";

const OPEN = `EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.type = 'pos.cancel_yourself')
  AND NOT EXISTS (SELECT 1 FROM order_events d WHERE d.order_id = o.id AND d.type IN ('pos.withdrawn', 'pos.cancel_done'))`;

export async function tillCancels(tx: PoolClient, storeIds: readonly string[], now: Date): Promise<TillCancel[]> {
  const { rows } = await tx.query<TillCancel>(
    `SELECT o.id AS order_id, o.store_id, o.short_code FROM orders o WHERE o.store_id = ANY($1::uuid[]) AND o.placed_at > $2::timestamptz - interval '1 day' AND o.pos_connection_id IS NOT NULL AND ${OPEN}
     ORDER BY o.placed_at LIMIT 50`, [[...storeIds], now]);
  return rows;
}

/** Anyone at the restaurant may say it; twice is the same as once. */
export async function markCanceledAtTill(deps: BoardDeps, actor: MerchantActor, orderId: string): Promise<{ order_id: string }> {
  return onOrder(deps, actor, orderId, { minimum: "STAFF", expectedVersion: null }, async (ctx) => {
    const asked = await ctx.tx.query("SELECT 1 FROM order_events WHERE order_id = $1 AND type = 'pos.cancel_yourself'", [ctx.order.id]);
    if (!asked.rowCount) throw new AppError("INVALID_TRANSITION", "There is nothing to cancel in your POS for this order");
    const open = await ctx.tx.query(`SELECT 1 FROM orders o WHERE o.id = $1 AND ${OPEN}`, [ctx.order.id]);
    if (open.rowCount) await orderEvent(ctx, { type: "pos.cancel_done", dimension: "POS" });
    return { order_id: ctx.order.id };
  });
}
