// get_fulfillment_options (specs/06 §5.7, 05 §3.3). Pickup timing, and courier delivery: EXACT (with a
// delivery_option_id for quote_order) for a saved address, an ESTIMATE range for a postal code. Never a street address.
import { FulfillmentOptionsInput, FulfillmentOptionsOutput, type McpLocale } from "@maple/contracts";
import { getCart as coreGetCart, getDeliveryOptions, readPublicMenu } from "@maple/core";
import { formatCents, getTranslator } from "@maple/i18n/server";
import { cartCustomer, scopedUser } from "./actors.ts";
import { defineTool } from "./defineTool.ts";
import { userLocale } from "./userLocale.ts";

type Delivery = FulfillmentOptionsOutput["delivery"];

function deliveryText(d: Delivery, locale: McpLocale): string {
  const t = getTranslator(locale);
  const money = (c: number) => formatCents(c, locale);
  const o = d.options?.[0];
  if (d.available && o?.customer_fee_cents !== undefined) {
    const [min = 0, max = 0] = o.eta_min_range; // schema: exactly two values
    return t("agent.delivery.exact", { fee: money(o.customer_fee_cents), min, max });
  }
  if (o?.customer_fee_range_cents) {
    const [low = 0, high = 0] = o.customer_fee_range_cents;
    return t("agent.delivery.estimate", { low: money(low), high: money(high) });
  }
  return t(`agent.delivery.unavailable.${d.reason_if_unavailable ?? "NOT_AVAILABLE_YET"}`);
}

export const getFulfillmentOptions = defineTool({
  name: "get_fulfillment_options",
  title: "Pickup or delivery",
  description:
    "Use this before quote_order to learn whether pickup and delivery are available for this cart, when pickup would " +
    "be ready, and what courier delivery costs. Pass a postal_code (estimate) or a saved address_id from " +
    "list_saved_addresses (exact price and a delivery_option_id for quote_order). Never pass a street address: the " +
    "user enters it on the checkout page.",
  input: FulfillmentOptionsInput,
  output: FulfillmentOptionsOutput,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "guest_or:orders:write",
  handler: async (input, ctx) => {
    const actor = await cartCustomer(ctx, input);
    const deps = ctx.services.commerce;
    const cart = await coreGetCart(deps, actor, input.cart_id);
    const now = deps.clock.now();
    const reviewer = (await scopedUser(ctx, "orders:read").catch(() => null))?.reviewMode ?? false; // review L2
    const menu = await readPublicMenu(deps, { slug: cart.store.slug, now, reviewer });
    const s = menu.store;
    const pickupOpen = s.accepts_pickup && s.open_now;
    const ready = pickupOpen ? new Date(now.getTime() + s.prep_time_minutes * 60_000).toISOString() : undefined;
    const found = await getDeliveryOptions(deps, actor, { cartId: input.cart_id, addressId: input.address_id, postalCode: input.postal_code });
    // Core labels options by kind in English; the agent sees them in the conversation's language (every option is courier).
    const locale = userLocale(ctx, input.locale);
    const label = getTranslator(locale)("agent.delivery.label");
    const delivery = found.options ? { ...found, options: found.options.map((o) => ({ ...o, label })) } : found;
    const data = { pickup: { available: pickupOpen, ...(ready ? { ready_at_estimate: ready } : {}), store_area: s.city }, delivery };
    const t = getTranslator(locale);
    // One language per answer (M8 A5): merchant name and city are variables, never part of the copy.
    const pickupText = pickupOpen
      ? t("agent.pickup.available", { store: s.name, city: s.city, minutes: s.prep_time_minutes })
      : t("agent.pickup.closed", { store: s.name });
    return { ok: true, data, text: `${pickupText} ${deliveryText(delivery, locale)}` };
  },
});
