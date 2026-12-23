// create_cart (specs/06 §5.4). Guests get a cart token once, in the result; linked users get their open cart back.
import { CreateCartInput, CreateCartOutput } from "@maple/contracts";
import { createCart as coreCreateCart } from "@maple/core";
import { LIMITS } from "../limits/index.ts";
import { scopedUser } from "./actors.ts";
import { cartMeta, cartText, mcpCart } from "./cartView.ts";
import { defineTool } from "./defineTool.ts";
import { enforceGuest } from "./limits.ts";

export const createCart = defineTool({
  name: "create_cart",
  title: "Start a cart",
  description:
    "Use this when the user wants to start an order at a restaurant. Pass store_slug from search_restaurants. Returns " +
    "the cart and, for guests, a cart_token: keep it and pass it with every later call for this cart. A connected " +
    "account gets its existing open cart at that restaurant back.",
  input: CreateCartInput,
  output: CreateCartOutput,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  access: "guest_or:orders:write",
  widget: "cart",
  handler: async (input, ctx) => {
    const user = await scopedUser(ctx, "orders:write");
    if (!user) await enforceGuest(ctx, LIMITS.guestCarts); // 06 §10: 10 guest carts per hour per user (per IP without a host id)
    const res = await coreCreateCart(ctx.services.commerce, {
      body: { store_slug: input.store_slug, ...(input.fulfillment ? { fulfillment: input.fulfillment } : {}) },
      channel: ctx.request.channel, userId: user?.userId ?? null,
    });
    const cart = mcpCart(res.cart);
    const data = { ...cart, ...(res.cart_token ? { cart_token: res.cart_token } : {}) };
    const text = `${cartText(cart)}${res.cart_token ? " Keep the cart_token for later calls." : ""}`;
    return { ok: true, data, text, meta: cartMeta(res.cart_token, cart) };
  },
});
