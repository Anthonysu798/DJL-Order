// Kitchen progress (08 §4.5): start preparing, mark ready (customer is told), and push the ready time back at most
// twice by 5/10/15 minutes (the customer is told each time).
import { AppError, type BoardOrder } from "@maple/contracts";
import { MINUTE_MS } from "@maple/domain";
import type { MerchantActor } from "../access/index.ts";
import { assertFoodMayLeave } from "../payments/index.ts";
import { notifyCustomer, onOrderOnce, orderEvent, transition, type BoardDeps, type TapInput } from "./orderAction.ts";

export type StepInput = TapInput;

export async function markPreparing(deps: BoardDeps, actor: MerchantActor, input: StepInput): Promise<BoardOrder> {
  return onOrderOnce(deps, actor, "preparing", input, async (ctx) => {
    await transition(ctx, "PREPARING");
    await ctx.tx.query("UPDATE orders SET fulfillment_status = 'PREPARING', version = version + 1 WHERE id = $1", [ctx.order.id]);
    await orderEvent(ctx, { type: "order.preparing", to: "PREPARING" });
  });
}

export async function markReady(deps: BoardDeps, actor: MerchantActor, input: StepInput): Promise<BoardOrder> {
  return onOrderOnce(deps, actor, "ready", input, async (ctx) => {
    const effects = await transition(ctx, "READY");
    await assertFoodMayLeave(ctx.tx, ctx.order.store_id);
    await ctx.tx.query("UPDATE orders SET fulfillment_status = 'READY', ready_at = $2, version = version + 1 WHERE id = $1", [ctx.order.id, ctx.now]);
    await orderEvent(ctx, { type: "order.ready", to: "READY" });
    // A delivery customer has nothing to collect: they hear when it is on the way (05 §7).
    if (effects.includes("NOTIFY_CUSTOMER") && ctx.order.fulfillment_type === "PICKUP") await notifyCustomer(ctx, "order.ready");
  });
}

export const MAX_PREP_ADJUSTMENTS = 2;

export async function adjustPrep(deps: BoardDeps, actor: MerchantActor, input: StepInput & { addMinutes: 5 | 10 | 15 }): Promise<BoardOrder> {
  return onOrderOnce(deps, actor, "adjust-prep", input, async (ctx) => {
    const o = ctx.order;
    if (o.fulfillment_status !== "ACCEPTED" && o.fulfillment_status !== "PREPARING") {
      throw new AppError("INVALID_TRANSITION", "The ready time can only change while the order is being made");
    }
    if (o.prep_adjustments >= MAX_PREP_ADJUSTMENTS) throw new AppError("VALIDATION_FAILED", "The ready time was already changed twice", { reason: "PREP_ADJUST_LIMIT" });
    const base = Math.max((o.promised_ready_at ?? ctx.now).getTime(), ctx.now.getTime());
    await ctx.tx.query(
      "UPDATE orders SET promised_ready_at = $2::timestamptz, promised_dropoff_at = promised_dropoff_at + ($2::timestamptz - promised_ready_at), prep_adjustments = prep_adjustments + 1, version = version + 1 WHERE id = $1",
      [o.id, new Date(base + input.addMinutes * MINUTE_MS)]);
    await orderEvent(ctx, { type: "order.prep_adjusted", dimension: "NOTE", data: { add_minutes: input.addMinutes } });
    await notifyCustomer(ctx, `order.delayed.${o.prep_adjustments + 1}`);
  });
}
