// Pickup handoff (08 §4.5): staff type the customer's 4-digit code; five wrong codes lock it for five minutes so it
// cannot be guessed at the counter. A manager can hand over without the code, with a reason on the timeline.
import { AppError, type BoardOrder } from "@maple/contracts";
import { verifyPickupCode } from "@maple/domain";
import type { MerchantActor } from "../access/index.ts";
import { assertFoodMayLeave } from "../payments/index.ts";
import { onOrder, orderEvent, readBack, transition, type ActionContext, type BoardDeps } from "./orderAction.ts";

export type PickupResult =
  | { readonly result: "VERIFIED"; readonly order: BoardOrder }
  | { readonly result: "WRONG_CODE"; readonly attemptsLeft: number }
  | { readonly result: "LOCKED"; readonly lockedUntil: string };

async function complete(ctx: ActionContext, via: "CODE" | "OVERRIDE", reason?: string): Promise<void> {
  await transition(ctx, "COMPLETED");
  await ctx.tx.query(
    `UPDATE orders SET fulfillment_status = 'COMPLETED', picked_up_at = $2, completed_at = $2, pickup_code_failures = 0,
       pickup_code_locked_until = NULL, version = version + 1 WHERE id = $1`, [ctx.order.id, ctx.now]);
  await orderEvent(ctx, { type: via === "CODE" ? "order.picked_up" : "order.handover_override", to: "COMPLETED", data: reason ? { reason_given: true } : {} });
}

async function assertReadyPickup(ctx: ActionContext): Promise<void> {
  if (ctx.order.fulfillment_type !== "PICKUP") throw new AppError("INVALID_TRANSITION", "Only pickup orders use a pickup code");
  if (ctx.order.fulfillment_status !== "READY") throw new AppError("INVALID_TRANSITION", "Mark the order ready before handing it over");
  await assertFoodMayLeave(ctx.tx, ctx.order.store_id); // before the code is looked at, so it costs no try
}

export async function verifyPickup(deps: BoardDeps, actor: MerchantActor, orderId: string, code: string): Promise<PickupResult> {
  return onOrder(deps, actor, orderId, { minimum: "STAFF", expectedVersion: null }, async (ctx) => {
    await assertReadyPickup(ctx);
    const o = ctx.order;
    if (!o.pickup_code) throw new AppError("INVALID_TRANSITION", "This order has no pickup code");
    const verdict = verifyPickupCode(o.pickup_code, code, { failures: o.pickup_code_failures, lockedUntil: o.pickup_code_locked_until }, ctx.now);
    if (verdict.result === "VERIFIED") {
      await complete(ctx, "CODE");
      return { result: "VERIFIED", order: await readBack(ctx) };
    }
    // A wrong code is a normal answer, not an error, so the failure count commits (and the code is never echoed).
    await ctx.tx.query("UPDATE orders SET pickup_code_failures = $2, pickup_code_locked_until = $3, version = version + 1 WHERE id = $1",
      [o.id, verdict.next.failures, verdict.next.lockedUntil]);
    if (verdict.result === "LOCKED") {
      if (!o.pickup_code_locked_until || o.pickup_code_locked_until <= ctx.now) await orderEvent(ctx, { type: "order.pickup_locked", dimension: "NOTE" });
      return { result: "LOCKED", lockedUntil: verdict.lockedUntil.toISOString() };
    }
    return { result: "WRONG_CODE", attemptsLeft: verdict.attemptsLeft };
  });
}

export async function handoverOverride(deps: BoardDeps, actor: MerchantActor, input: { orderId: string; expectedVersion: number; reason: string }): Promise<BoardOrder> {
  return onOrder(deps, actor, input.orderId, { minimum: "MANAGER", expectedVersion: input.expectedVersion }, async (ctx) => {
    await assertReadyPickup(ctx);
    await complete(ctx, "OVERRIDE", input.reason);
    return readBack(ctx);
  });
}
