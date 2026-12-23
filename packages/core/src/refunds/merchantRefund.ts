// A restaurant refunds its own order (08 §2, §9): MANAGER up to $50 per order, OWNER up to what was charged, both with a
// sign-in from the last 10 min. The money comes from the restaurant's own balance and DJL Order keeps its fee (04 §7.1).
// "Can't make it" (08 §4.4) cancels an accepted order; the worker then refunds all of it, DJL Order's fee included.
import { AppError, type BoardOrder, type OrderRefunds, type RefundPreview, type RefundWantBody } from "@maple/contracts";
import { MANAGER_REFUND_LIMIT_CENTS } from "@maple/domain";
import { requireRole, type MerchantActor } from "../access/index.ts";
import { assertRecentRefundAuth, onOrder, orderEvent, readBack, type ActionContext, type BoardDeps } from "../merchantOrders/index.ts";
import { CANCELABLE_AFTER_ACCEPT, createRefund, queueCancel, type RefundReason } from "../payments/index.ts";
import { priceRefund, readRefunds, wantOf } from "./refundView.ts";

const MANAGER = { minimum: "MANAGER", expectedVersion: null } as const;

const overLimit = (ctx: ActionContext, actor: MerchantActor, total: bigint): boolean =>
  requireRole(actor, ctx.order.store_id, "MANAGER") === "MANAGER" && total > MANAGER_REFUND_LIMIT_CENTS;

function found<T>(value: T | null): T {
  if (value === null) throw new AppError("NOT_FOUND", "Order not found");
  return value;
}

export async function getMerchantRefunds(deps: BoardDeps, actor: MerchantActor, orderId: string): Promise<OrderRefunds> {
  return onOrder(deps, actor, orderId, MANAGER, async (ctx) => found(await readRefunds(ctx.tx, orderId, null)));
}

export async function previewMerchantRefund(deps: BoardDeps, actor: MerchantActor, orderId: string, want: RefundWantBody): Promise<RefundPreview> {
  return onOrder(deps, actor, orderId, MANAGER, async (ctx) =>
    found(await priceRefund(ctx.tx, orderId, wantOf(want), "RESTAURANT", (total) => (overLimit(ctx, actor, total) ? "OWNER" : "NOW"))).preview);
}

export interface MerchantRefundInput {
  readonly orderId: string; readonly expectedVersion: number; readonly want: RefundWantBody; readonly reason: RefundReason; readonly recentAuthAt: Date | null;
}

export async function issueMerchantRefund(deps: BoardDeps, actor: MerchantActor, input: MerchantRefundInput): Promise<OrderRefunds> {
  return onOrder(deps, actor, input.orderId, { minimum: "MANAGER", expectedVersion: input.expectedVersion }, async (ctx) => {
    assertRecentRefundAuth(ctx.now, input.recentAuthAt);
    await createRefund(ctx.tx, ctx.now, {
      orderId: input.orderId, want: wantOf(input.want), reason: input.reason, responsibility: "RESTAURANT",
      requestedBy: { kind: "MERCHANT", id: actor.userId }, actor: { kind: "MERCHANT", id: actor.userId },
    }, (total) => {
      if (overLimit(ctx, actor, total)) throw new AppError("ROLE_NOT_ALLOWED", "Refunds over $50 on one order need the store owner");
      return "NOW";
    });
    return found(await readRefunds(ctx.tx, input.orderId, null));
  });
}

export interface CannotFulfilInput {
  readonly orderId: string; readonly expectedVersion: number; readonly reason: "ITEM_UNAVAILABLE" | "STORE_CLOSED" | "OTHER"; readonly recentAuthAt: Date | null;
}

export async function cannotFulfil(deps: BoardDeps, actor: MerchantActor, input: CannotFulfilInput): Promise<BoardOrder> {
  return onOrder(deps, actor, input.orderId, { minimum: "MANAGER", expectedVersion: input.expectedVersion }, async (ctx) => {
    assertRecentRefundAuth(ctx.now, input.recentAuthAt);
    if (!CANCELABLE_AFTER_ACCEPT.includes(ctx.order.fulfillment_status)) throw new AppError("INVALID_TRANSITION", "This order can no longer be canceled");
    await queueCancel(ctx.tx, { orderId: ctx.order.id, why: input.reason, by: { kind: "MERCHANT", id: actor.userId }, now: ctx.now });
    await orderEvent(ctx, { type: "order.cannot_fulfil", dimension: "NOTE", data: { reason: input.reason } });
    await ctx.tx.query("UPDATE orders SET version = version + 1 WHERE id = $1", [ctx.order.id]);
    return readBack(ctx);
  });
}
