// quote_order (specs/06 §5.8). Server-priced, hashed quote; the agent shows display_text verbatim and must not
// recompute anything (AGENTS §5 Money).
import { QuoteOrderInput, QuoteOrderOutput } from "@maple/contracts";
import { createQuote, getCart as coreGetCart } from "@maple/core";
import { LIMITS } from "../limits/index.ts";
import { cartCustomer } from "./actors.ts";
import { getTranslator } from "@maple/i18n/server";
import { mcpCart } from "./cartView.ts";
import { defineTool } from "./defineTool.ts";
import { enforce } from "./limits.ts";
import { savedPayOffer } from "./savedPay.ts";
import { quoteOutput, quoteSummary } from "./quoteView.ts";
import { userLocale } from "./userLocale.ts";

export const quoteOrder = defineTool({
  name: "quote_order",
  title: "Price the order",
  description:
    "Use this when the cart is ready, to get the all-in price: items, fees, tax, tip and total in CAD. Pass " +
    "expected_revision and the fulfillment from get_fulfillment_options; for delivery pass delivery_option_id when " +
    "get_fulfillment_options returned one. Show display_text to the user exactly as given and ask them to confirm. A " +
    "Pay button for the user's saved card may show under the total; only the user can tap it. Otherwise call " +
    "create_checkout_link once they confirm. Never say it is paid before the order exists, and never ask for card " +
    "details. A PROVISIONAL quote is a delivery estimate: the user adds the street address on the checkout page and sees " +
    "the exact total there. Tips default to none; add one only if the user asks.",
  input: QuoteOrderInput,
  output: QuoteOrderOutput,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "guest_or:orders:write",
  widget: "checkout-card",
  handler: async (input, ctx) => {
    const actor = await cartCustomer(ctx, input);
    await enforce(ctx, LIMITS.quotes, `cart:${input.cart_id}`); // after ownership: unknown ids never create buckets
    const deps = ctx.services.commerce;
    const q = await createQuote(deps, actor, {
      cartId: input.cart_id,
      body: {
        expected_revision: input.expected_revision, fulfillment: input.fulfillment, ...(input.tip ? { tip: input.tip } : {}),
        ...(input.delivery_option_id ? { delivery_option_id: input.delivery_option_id } : {}),
      },
    });
    const view = await coreGetCart(deps, actor, input.cart_id);
    const cart = mcpCart(view);
    const locale = userLocale(ctx, input.locale);
    const offer = await savedPayOffer(ctx, actor, q.quote_id, locale); // for our card only: never in data or text
    const data = quoteOutput(q, locale, view.store.timezone);
    // "9:13 p.m." ends with its own full stop.
    const ready = data.ready_at_local ? ` ${getTranslator(locale)("agent.quote.ready", { time: data.ready_at_local })}.`.replace(/\.\.$/, ".") : "";
    return {
      ok: true, data, text: `${quoteSummary(q, locale, deps.clock.now())}${ready}\n${data.display_text}`,
      meta: { "maple/cart": cart, ...(offer ? { "maple/saved_pay": offer } : {}), ...(input.cart_token ? { "maple/cart_token": input.cart_token } : {}) },
    };
  },
});
