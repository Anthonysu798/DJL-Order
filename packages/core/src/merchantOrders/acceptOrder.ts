// Accept (08 §4.2, ADR-007): PLACED → ACCEPTED, ready time = now + chosen prep (the chips already start from
// store default + busy extra, 08 §4.2, so busy minutes are not added again), then capture the
// authorized amount, submit to the POS when connected, and tell the customer. All three are outbox rows.
import type { BoardOrder } from "@maple/contracts";
import { MINUTE_MS } from "@maple/domain";
import type { MerchantActor } from "../access/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { notifyCustomer, onOrderOnce, orderEvent, transition, type ActionContext, type BoardDeps, type TapInput } from "./orderAction.ts";

export interface AcceptInput extends TapInput { readonly prepMinutes: number }

/** Shared by accept and accept-with-changes; `capture` carries the repriced amount when items were removed. */
export async function markAccepted(ctx: ActionContext, prepMinutes: number, capture: { amountCents: number; feeCents: number } | null) {
  const effects = await transition(ctx, "ACCEPTED");
  const readyAt = new Date(ctx.now.getTime() + prepMinutes * MINUTE_MS);
  await ctx.tx.query(
    `UPDATE orders SET fulfillment_status = 'ACCEPTED', accepted_at = $2, promised_ready_at = $3::timestamptz,
       promised_dropoff_at = promised_dropoff_at + ($3::timestamptz - promised_ready_at), -- the ride takes as long as quoted (05 §7)
       pos_status = CASE WHEN pos_connection_id IS NOT NULL AND pos_status = 'NOT_REQUIRED' THEN 'PENDING' ELSE pos_status END,
       version = version + 1
     WHERE id = $1`, [ctx.order.id, ctx.now, readyAt]);
  await orderEvent(ctx, { type: "order.accepted", to: "ACCEPTED", data: { prep_minutes: prepMinutes, changed: capture !== null } });
  if (effects.includes("CAPTURE_PAYMENT")) {
    // AUTHORIZED → CAPTURE_PENDING now; the worker settles CAPTURED / CAPTURE_FAILED from the provider's answer.
    await ctx.tx.query("UPDATE payments SET status = 'CAPTURE_PENDING', version = version + 1 WHERE order_id = $1 AND status = 'AUTHORIZED'", [ctx.order.id]);
    await ctx.tx.query("UPDATE orders SET payment_status = 'CAPTURE_PENDING', version = version + 1 WHERE id = $1", [ctx.order.id]);
    await enqueueEffect(ctx.tx, {
      topic: "payment.capture", aggregateId: ctx.order.id, effectKey: `capture:${ctx.order.id}`, availableAt: ctx.now,
      payload: { order_id: ctx.order.id, ...(capture ? { amount_cents: capture.amountCents, application_fee_cents: capture.feeCents } : {}) },
    });
  }
  const pos = await ctx.tx.query<{ pos: boolean }>("SELECT pos_connection_id IS NOT NULL AS pos FROM orders WHERE id = $1", [ctx.order.id]);
  if (pos.rows[0]?.pos) {
    await enqueueEffect(ctx.tx, { topic: "pos.submit", aggregateId: ctx.order.id, effectKey: `pos:${ctx.order.id}`, payload: { order_id: ctx.order.id }, availableAt: ctx.now });
  }
  if (effects.includes("NOTIFY_CUSTOMER")) await notifyCustomer(ctx, capture ? "order.accepted_with_changes" : "order.accepted");
}

export async function acceptOrder(deps: BoardDeps, actor: MerchantActor, input: AcceptInput): Promise<BoardOrder> {
  return onOrderOnce(deps, actor, "accept", input, async (ctx) => {
    await markAccepted(ctx, input.prepMinutes, null);
  });
}
