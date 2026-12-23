// EC-163: the customer asked to cancel after the kitchen accepted. Staff decide on the board. Declining tells the
// customer; approving queues `order.cancel_approved`, which cancels the order and refunds or voids it in the worker
// (money moves only from the outbox, never in this request).
// Approving refunds the whole order, so it follows the refund limits of 08 §2: STAFF may only decline, MANAGER may
// approve up to $50, OWNER up to the captured amount, and either needs a sign-in in the last 10 min (AGENTS §5).
import { AppError, type BoardOrder } from "@maple/contracts";
import { requireRole, type MerchantActor } from "../access/index.ts";
import { MANAGER_REFUND_LIMIT_CENTS } from "@maple/domain";
import { queueCancel } from "../payments/index.ts";
import { boardOrder } from "./boardRows.ts";
import { notifyCustomer, onOrder, orderEvent, readBack, type ActionContext, type BoardDeps } from "./orderAction.ts";

export const REFUND_RECENT_AUTH_MS = 10 * 60_000;

function assertMayRefund(ctx: ActionContext, actor: MerchantActor, recentAuthAt: Date | null): void {
  const role = requireRole(actor, ctx.order.store_id, "MANAGER");
  if (role === "MANAGER" && BigInt(ctx.order.total_cents) > MANAGER_REFUND_LIMIT_CENTS) {
    throw new AppError("ROLE_NOT_ALLOWED", "Refunds over $50 need the store owner");
  }
  assertRecentRefundAuth(ctx.now, recentAuthAt);
}

export function assertRecentRefundAuth(now: Date, recentAuthAt: Date | null): void {
  if (!recentAuthAt || now.getTime() - recentAuthAt.getTime() > REFUND_RECENT_AUTH_MS) {
    throw new AppError("STEP_UP_REQUIRED", "For your security, confirm it's you with a new code first.");
  }
}

export async function answerCancelRequest(
  deps: BoardDeps, actor: MerchantActor, input: { orderId: string; expectedVersion: number; approve: boolean; recentAuthAt: Date | null },
): Promise<BoardOrder> {
  return onOrder(deps, actor, input.orderId, { minimum: "STAFF", expectedVersion: input.expectedVersion }, async (ctx) => {
    if (!(await boardOrder(ctx.tx, ctx.order.id))?.cancel_requested) throw new AppError("INVALID_TRANSITION", "There is no open cancel request");
    if (input.approve) assertMayRefund(ctx, actor, input.recentAuthAt); // M5 security review H1
    await orderEvent(ctx, { type: "order.cancel_request_answered", dimension: "NOTE", data: { approve: input.approve } });
    await ctx.tx.query("UPDATE orders SET version = version + 1 WHERE id = $1", [ctx.order.id]);
    if (input.approve) {
      await queueCancel(ctx.tx, { orderId: ctx.order.id, why: "CUSTOMER_REQUEST", by: { kind: "MERCHANT", id: actor.userId }, now: ctx.now });
    } else {
      await notifyCustomer(ctx, "order.cancel_declined");
    }
    return readBack(ctx);
  });
}
