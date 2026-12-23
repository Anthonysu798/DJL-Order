// Reject (08 §4.4, ADR-007): PLACED → REJECTED with a reason, the card hold is voided after commit. The void key is
// shared with the accept-timeout and customer-cancel voids, so racing paths release the hold exactly once.
import type { BoardOrder } from "@maple/contracts";
import { screenMerchantText } from "@maple/domain";
import type { MerchantActor } from "../access/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { notifyCustomer, onOrderOnce, orderEvent, transition, type BoardDeps, type TapInput } from "./orderAction.ts";

export type RejectReason = "TOO_BUSY" | "ITEM_UNAVAILABLE" | "CLOSING_SOON" | "CANT_DELIVER_THERE" | "OTHER";
/** 02 sanitizer (security review L2): markup, links, invisible and control characters go; blocked text is dropped. */
function cleanDetail(detail: string | undefined): string | null {
  if (!detail) return null;
  const r = screenMerchantText("REJECT_DETAIL", detail);
  return r.status === "BLOCK" || r.text.length === 0 ? null : r.text;
}

export interface RejectInput extends TapInput { readonly reason: RejectReason; readonly detail?: string }

const CANCEL_REASON: Readonly<Record<RejectReason, string>> = {
  TOO_BUSY: "MERCHANT_REJECTED", ITEM_UNAVAILABLE: "ITEM_UNAVAILABLE", CLOSING_SOON: "STORE_CLOSED",
  CANT_DELIVER_THERE: "DELIVERY_UNAVAILABLE", OTHER: "MERCHANT_REJECTED",
};

export async function rejectOrder(deps: BoardDeps, actor: MerchantActor, input: RejectInput): Promise<BoardOrder> {
  return onOrderOnce(deps, actor, "reject", input, async (ctx) => {
    const effects = await transition(ctx, "REJECTED", input.reason);
    // The free-text detail is staff text shown to the customer: length-capped by the contract, stored, never logged.
    await ctx.tx.query(
      `UPDATE orders SET fulfillment_status = 'REJECTED', canceled_at = $2, cancel_reason = $3, reject_reason_detail = $4, version = version + 1
       WHERE id = $1`, [ctx.order.id, ctx.now, CANCEL_REASON[input.reason], cleanDetail(input.detail)]);
    await orderEvent(ctx, { type: "order.rejected", to: "REJECTED", data: { reason: input.reason } });
    if (effects.includes("VOID_PAYMENT")) {
      await enqueueEffect(ctx.tx, { topic: "payment.void", aggregateId: ctx.order.id, effectKey: `void:${ctx.order.id}`, payload: { order_id: ctx.order.id, reason: "MERCHANT_REJECTED" }, availableAt: ctx.now });
    }
    if (effects.includes("NOTIFY_CUSTOMER")) await notifyCustomer(ctx, "order.rejected");
  });
}
