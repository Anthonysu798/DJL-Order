// search_restaurants (specs/06 §5.1). Anonymous. Location is a postal code or place name only (AGENTS §5).
import { type SearchResult, SearchRestaurantsInput, SearchRestaurantsOutput, SearchStoresRequest } from "@maple/contracts";
import { searchStores } from "@maple/core";
import { formatCents } from "@maple/i18n/server";
import { LIMITS } from "../limits/index.ts";
import { scopedUser } from "./actors.ts";
import { defineTool } from "./defineTool.ts";
import { ToolRefusal } from "./errors.ts";
import { enforceGuest } from "./limits.ts";

/** Says why, so the assistant tells the user the right thing (EC-003). */
function emptyText(reason: string | undefined, place: string, waitlist: string): string {
  if (reason === "NO_LIVE_STORES_NEARBY") return `DJL Order isn't in ${place || "that area"} yet. Tell the user, and offer to look somewhere else. They can ask for an email when it opens at ${waitlist}`;
  if (reason === "ALL_CLOSED") return `Every restaurant near ${place || "the user"} is closed right now.`;
  return `No restaurants near ${place || "the user"} match that.`;
}

const card = (r: SearchResult) => ({
  store_slug: r.slug, name: r.name, cuisines: r.cuisines.slice(0, 5), city: r.city, distance_km: r.distance_km, open_now: r.open_now,
  ...(r.closes_at_local ? { closes_at_local: r.closes_at_local } : {}), ...(r.opens_at_local ? { opens_at_local: r.opens_at_local } : {}),
  ...(r.pickup.ready_in_min !== undefined ? { pickup_ready_in_min: r.pickup.ready_in_min } : {}),
  delivery_available: r.delivery.available, service_fee_cents: r.service_fee_cents, ...(r.price_level ? { price_level: r.price_level } : {}), badges: r.badges.slice(0, 3),
  ...(r.matched_items ? { matched_items: r.matched_items.map((m) => ({ name: m.name, price_cents: m.price_cents })) } : {}),
});
type Card = ReturnType<typeof card>;

const line = (r: Card) => {
  const state = r.open_now ? "open" : r.opens_at_local ? `opens at ${r.opens_at_local}, can't take orders yet` : "closed";
  const fee = r.service_fee_cents > 0 ? `, + ${formatCents(r.service_fee_cents, "en-CA")} service fee per order` : "";
  return `${r.name} (${state}, ${r.distance_km} km${r.pickup_ready_in_min !== undefined ? `, pickup in ${r.pickup_ready_in_min} min` : ""}${r.delivery_available ? ", delivers" : ""}${fee})`;
};

/** EC-238: nothing matches, so say what is open instead, and that it is something else. */
const insteadText = (nearby: readonly Card[]) => (nearby.length === 0 ? " Try other words or fewer filters."
  : ` Open near there now, but not a match: ${nearby.map(line).join("; ")}. Tell the user there is no match, then offer these.`);

function listText(results: readonly Card[], place: string): string {
  const nearest = [...results].sort((a, b) => a.distance_km - b.distance_km)[0];
  return `Restaurants near ${place || "the user"}: ${results.map(line).join("; ")}.${results.length > 1 && nearest ? ` Nearest of these: ${nearest.name}.` : ""}`;
}

const POSTAL = /^[A-Za-z]\d[A-Za-z](?:[ -]?\d[A-Za-z]\d)?$/;

export const searchRestaurants = defineTool({
  name: "search_restaurants",
  title: "Find restaurants",
  description:
    "Use this when the user wants to order food and you know roughly where they are. Pass a Canadian postal code " +
    "(for example M5V 2T6) or a city or neighbourhood name; never a street address or exact coordinates. Ask for one if " +
    "you do not have it. The optional query matches restaurant names, cuisines and dishes. Use sort NEAREST when the user " +
    "asks for the closest place. If nothing matches, nearby_open lists other open places. Returns open status, pickup " +
    "time, the service fee added once per order, and whether delivery is offered; use store_slug with get_restaurant_menu.",
  input: SearchRestaurantsInput,
  output: SearchRestaurantsOutput,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  access: "public",
  widget: "restaurant-list",
  handler: async (input, ctx) => {
    if (!input.postal_code && !input.place) {
      throw new ToolRefusal("VALIDATION_FAILED", "Give a postal code or a place name.", "Ask the user for their postal code or city, then call again.");
    }
    if (input.postal_code && !POSTAL.test(input.postal_code)) { // EC-002: a US ZIP or a typo
      throw new ToolRefusal("INVALID_LOCATION", "That isn't a Canadian postal code.", "Ask for a Canadian postal code like M5V 2T6.");
    }
    await enforceGuest(ctx, LIMITS.searchPerMinute);
    await enforceGuest(ctx, LIMITS.searchPerDay);
    const reviewer = (await scopedUser(ctx, "orders:read").catch(() => null))?.reviewMode ?? false;
    const req = SearchStoresRequest.parse({
      ...(input.query ? { query: input.query } : {}),
      location: { ...(input.postal_code ? { postal_code: input.postal_code } : {}), ...(input.place ? { text: input.place } : {}) },
      fulfillment: input.fulfillment, page_size: input.page_size, sort: input.sort,
      ...(input.dietary ? { dietary: input.dietary } : {}), ...(input.max_price_level ? { max_price_level: input.max_price_level } : {}),
      ...(input.cursor ? { cursor: input.cursor } : {}),
    });
    const res = await searchStores(ctx.services.search, req, { reviewMode: reviewer });
    const results = res.results.map(card);
    const waitlist = `${ctx.services.commerce.webOrigin}/waitlist`;
    const data = {
      location_label: res.location_resolved.label, approximate: res.location_resolved.approximate, results,
      ...(res.next_cursor ? { next_cursor: res.next_cursor } : {}), ...(res.empty_reason ? { empty_reason: res.empty_reason } : {}),
      ...(res.nearby_open ? { nearby_open: res.nearby_open.map(card) } : {}),
      ...(res.empty_reason === "NO_LIVE_STORES_NEARBY" ? { waitlist_url: waitlist } : {}),
    };
    const text = results.length > 0 ? listText(results, data.location_label)
      : `${emptyText(res.empty_reason, data.location_label, waitlist)}${res.empty_reason === "NO_MATCH" ? insteadText(data.nearby_open ?? []) : ""}`;
    return { ok: true, data, text };
  },
});
