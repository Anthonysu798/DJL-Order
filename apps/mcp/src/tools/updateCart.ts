// update_cart (specs/06 §5.5). Batch operations against an expected revision; a stale revision returns
// REVISION_CONFLICT and the agent re-reads with get_cart.
import { UpdateCartInput } from "@maple/contracts";
import { McpCart } from "@maple/contracts";
import { getCart as coreGetCart, toolIdempotencyKey, updateCart as coreUpdateCart } from "@maple/core";
import { LIMITS } from "../limits/index.ts";
import { actorLabel, cartCustomer } from "./actors.ts";
import { cartMeta, cartText, mcpCart } from "./cartView.ts";
import { defineTool } from "./defineTool.ts";

import { enforce } from "./limits.ts";

export const updateCart = defineTool({
  name: "update_cart",
  title: "Change the cart",
  description:
    "Use this to add, change or remove items. Send all changes in one call as operations, with expected_revision from " +
    "the last cart result. add needs item_key and the option choices from get_menu_item (group_key, option_key). " +
    "Ask the user before choosing required options. cutlery: true adds cutlery and napkins, only when " +
    "the user asks; it never changes the price and can be sent without operations. On REVISION_CONFLICT call get_cart and repeat with the new revision.",
  input: UpdateCartInput,
  output: McpCart,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "guest_or:orders:write",
  widget: "cart",
  handler: async (input, ctx) => {
    const actor = await cartCustomer(ctx, input);
    await enforce(ctx, LIMITS.cartWrites, `cart:${input.cart_id}`); // after ownership: unknown ids never create buckets
    const key = toolIdempotencyKey(input.idempotency_key, actorLabel(actor), "update_cart", input, input.expected_revision);
    const view = await coreUpdateCart(ctx.services.commerce, actor, {
      cartId: input.cart_id, idempotencyKey: key,
      body: {
        expected_revision: input.expected_revision, ...(input.operations ? { operations: input.operations } : {}),
        ...(input.cutlery === undefined ? {} : { cutlery: input.cutlery }),
      },
    });
    const cart = mcpCart(view);
    return { ok: true, data: cart, text: cartText(cart), meta: cartMeta(input.cart_token, cart) };
  },
});

export const getCart = defineTool({
  name: "get_cart",
  title: "Show the cart",
  description:
    "Use this to read the current cart, for example after REVISION_CONFLICT or when the user asks what is in it. " +
    "Lines marked available: false or warnings must be resolved with update_cart before quote_order.",
  input: UpdateCartInput.pick({ cart_id: true, cart_token: true }),
  output: McpCart,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "guest_or:orders:write",
  widget: "cart",
  handler: async (input, ctx) => {
    const actor = await cartCustomer(ctx, input);
    const cart = mcpCart(await coreGetCart(ctx.services.commerce, actor, input.cart_id));
    return { ok: true, data: cart, text: cartText(cart), meta: cartMeta(input.cart_token, cart) };
  },
});
