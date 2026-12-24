// The reviewers' test kitchen accepts by itself (06 §12): host reviewers must see a whole order without a person at a
// tablet. Queued by onAuthorized only for a review_only store with auto_accept and a test payment; all three are checked
// again here, so flipping a flag on a real restaurant can never capture a card for food nobody agreed to cook.
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { cancelForStop, inSystemTx, safetyStopped, type SystemPaymentsDeps } from "../payments/index.ts";
import { markAccepted } from "./acceptOrder.ts";
import { lockOrderRow } from "./orderAction.ts";

/** order.auto_accept {order_id} */
export async function autoAcceptTestOrder(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    const order = await lockOrderRow(tx, String(row.payload["order_id"]));
    if (!order || order.fulfillment_status !== "PLACED" || order.payment_status !== "AUTHORIZED" || now >= order.accept_deadline_at) return;
    if (await safetyStopped(tx, order.store_id)) return cancelForStop(tx, order, now); // EC-243
    const { rows } = await tx.query<{ ok: boolean; busy: number }>(
      "SELECT s.review_only AND s.auto_accept AND NOT o.livemode AS ok, CASE WHEN s.busy_until IS NULL OR s.busy_until > $2 THEN s.busy_extra_minutes ELSE 0 END AS busy FROM orders o JOIN stores s ON s.id = o.store_id WHERE o.id = $1", [order.id, now]);
    if (rows[0]?.ok) await markAccepted({ tx, order, actor: "SYSTEM", now }, order.prep_time_minutes + rows[0].busy, null);
  });
  return { kind: "DONE" };
}
