// create_checkout_link (specs/06 §5.9). Returns a one-time link to DJL Order's own checkout page: the agent never handles
// card details, and the one-time key rides in the URL fragment (#k=), never the query (AGENTS §5).
import { CreateCheckoutLinkInput, CreateCheckoutLinkOutput } from "@maple/contracts";
import { createCheckout } from "@maple/core";
import { getTranslator } from "@maple/i18n/server";
import { LIMITS } from "../limits/index.ts";
import { cartCustomer } from "./actors.ts";
import { defineTool } from "./defineTool.ts";
import { enforce } from "./limits.ts";
import { requestedLocale } from "./userLocale.ts";

export const createCheckoutLink = defineTool({
  name: "create_checkout_link",
  title: "Get the payment link",
  description:
    "Use this only after the user confirmed the total from quote_order. Pass quote_id and quote_hash from that result. " +
    "Returns a secure DJL Order link where the user pays; give them the link as is. Nothing is charged until the " +
    "restaurant accepts the order. Never ask the user for card details in the conversation.",
  input: CreateCheckoutLinkInput,
  output: CreateCheckoutLinkOutput,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "guest_or:orders:write",
  widget: "checkout-card",
  handler: async (input, ctx) => {
    const actor = await cartCustomer(ctx, input);
    await enforce(ctx, LIMITS.checkoutLinks, `cart:${input.cart_id}`); // after ownership: unknown ids never create buckets
    const locale = requestedLocale(ctx, input.locale); // the link opens in it and order texts use it (07 §8)
    const res = await createCheckout(ctx.services.commerce, actor, {
      quote_id: input.quote_id, quote_hash: input.quote_hash, ...(locale ? { locale } : {}),
    });
    const instructions = getTranslator(locale ?? "en-CA")("agent.checkout.instructions");
    const data = { ...res, instructions };
    return { ok: true, data, text: `Payment link for ${res.store_name}: ${res.checkout_url} — ${instructions}` };
  },
});
