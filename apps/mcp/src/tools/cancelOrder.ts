// cancel_order (specs/06 §5.13). Before the restaurant accepts: canceled and the hold is released (ADR-007). After:
// the restaurant is asked. Linked users (orders:write) by order_id; guests by cart_id + cart_token.
import { CancelOrderInput, CancelOrderOutput } from "@maple/contracts";
import { cancelOrder as coreCancel, getOrderStatus as coreOrderStatus } from "@maple/core";
import { getTranslator } from "@maple/i18n/server";
import { LIMITS } from "../limits/index.ts";
import { actorLabel, orderCustomer } from "./actors.ts";
import { defineTool } from "./defineTool.ts";
import { orderRef } from "./getOrderStatus.ts";
import { enforce } from "./limits.ts";
import { userLocale } from "./userLocale.ts";

export const cancelOrder = defineTool({
  name: "cancel_order",
  title: "Cancel an order",
  description:
    "Use this only when the user clearly asks to cancel. Before the restaurant accepts, the order is canceled and the " +
    "card hold is released. After it accepts, the restaurant is asked and decides. Confirm with the user first.",
  input: CancelOrderInput,
  output: CancelOrderOutput,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  access: "guest_or:orders:write",
  widget: "order-tracker",
  handler: async (input, ctx) => {
    const { actor, lookup } = await orderCustomer(ctx, input, "orders:write");
    await enforce(ctx, LIMITS.orderWrites, actorLabel(actor)); // per actor: others cannot exhaust the owner's budget (review L1)
    const deps = ctx.services.commerce;
    const res = await coreCancel(deps, actor, lookup, input.reason);
    const message = getTranslator(userLocale(ctx))(`agent.cancel.${res.result}`);
    const order = await coreOrderStatus(deps, actor, lookup);
    return {
      ok: true, data: { result: res.result, stage: res.stage, message }, text: message,
      meta: { "maple/order": order, "maple/order_ref": orderRef(input) },
    };
  },
});
