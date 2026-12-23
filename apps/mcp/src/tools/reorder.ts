// reorder (specs/06 §5.12). Rebuilds a past order into the user's cart at today's menu and prices; every difference
// is reported so the agent can tell the user before quoting.
import { ReorderInput, ReorderOutput } from "@maple/contracts";
import { reorder as coreReorder, toolIdempotencyKey } from "@maple/core";
import { linkedUser } from "./actors.ts";
import { cartMeta, cartText, mcpCart } from "./cartView.ts";
import { defineTool } from "./defineTool.ts";

import { enforce } from "./limits.ts";
import { LIMITS } from "../limits/index.ts";

export const reorder = defineTool({
  name: "reorder",
  title: "Order again",
  description:
    "Use this when a connected user wants the same order as before. Pass order_id from list_my_orders. Items are added " +
    "at today's prices to their cart; tell the user about every entry in changes (unavailable items, new prices, " +
    "dropped options) before calling quote_order.",
  input: ReorderInput,
  output: ReorderOutput,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  access: "orders:write",
  widget: "cart",
  handler: async (input, ctx) => {
    const user = await linkedUser(ctx);
    await enforce(ctx, LIMITS.cartWrites, `user:${user.userId}`);
    const key = toolIdempotencyKey(input.idempotency_key, `user:${user.userId}`, "reorder", input, null);
    const res = await coreReorder(ctx.services.commerce, {
      userId: user.userId, orderId: input.order_id, channel: ctx.request.channel, idempotencyKey: key, reviewer: user.reviewMode,
    });
    const cart = mcpCart(res.cart);
    const notes = res.changes.length > 0 ? ` ${res.changes.length} change(s) since last time: tell the user.` : "";
    return { ok: true, data: { ...cart, changes: res.changes }, text: `${cartText(cart)}${notes}`, meta: cartMeta(undefined, cart) };
  },
});
