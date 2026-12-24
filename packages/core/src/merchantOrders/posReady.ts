// The kitchen marked the ticket ready on its own till (02 §10.3): the same as tapping Ready on the tablet. Called with the
// answer read from the till, inside the caller's transaction. Anything the tablet already did wins.
import { transitionOrder } from "@maple/domain";
import type { PoolClient } from "pg";
import { safetyStopped } from "../payments/index.ts";
import { lockOrderRow, notifyCustomer, orderEvent, type ActionContext } from "./orderAction.ts";

export async function posMarksReady(tx: PoolClient, orderId: string, now: Date): Promise<boolean> {
  const order = await lockOrderRow(tx, orderId);
  if (!order || (order.fulfillment_status !== "ACCEPTED" && order.fulfillment_status !== "PREPARING")) return false;
  if (await safetyStopped(tx, order.store_id)) return false; // EC-243: stopped food is never announced
  const { effects } = transitionOrder({
    from: order.fulfillment_status, to: "READY", actor: "POS", fulfillment: order.fulfillment_type, now, acceptDeadlineAt: order.accept_deadline_at, paymentAuthorized: false,
  });
  const ctx: ActionContext = { tx, order, actor: "SYSTEM", now };
  await tx.query("UPDATE orders SET fulfillment_status = 'READY', ready_at = $2, version = version + 1 WHERE id = $1", [order.id, now]);
  await orderEvent(ctx, { type: "order.ready", to: "READY", data: { by: "POS" } });
  if (effects.includes("NOTIFY_CUSTOMER") && order.fulfillment_type === "PICKUP") await notifyCustomer(ctx, "order.ready");
  return true;
}
