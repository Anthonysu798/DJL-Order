// Read tools on the public catalog (specs/06 §5.1–5.3). Anonymous; structuredContent stays under 4 KB, the full
// menu tree rides in _meta for the menu widget only.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { DietaryFilter } from "../search/index.ts";
import { PublicAllergens, StableKey, StoreOrdering } from "../catalog/index.ts";
import { StoreSlug } from "./common.ts";

export const SearchRestaurantsInput = z.strictObject({
  query: z.string().trim().min(1).max(80).optional(),
  /** 06 §5.1 + AGENTS §5: postal code or place name; coordinates are rounded to 2 decimals server-side. */
  postal_code: z.string().trim().min(3).max(12).optional(), // the tool checks the shape itself, to answer EC-002 helpfully
  place: z.string().trim().min(2).max(120).optional(),
  fulfillment: z.enum(["PICKUP", "DELIVERY", "EITHER"]).default("EITHER"),
  dietary: z.array(DietaryFilter).max(5).optional(),
  max_price_level: z.number().int().min(1).max(4).optional(),
  sort: z.enum(["BEST_MATCH", "NEAREST"]).default("BEST_MATCH"),
  cursor: z.string().max(200).optional(),
  page_size: z.number().int().min(1).max(10).default(5),
});

export const RestaurantCard = z.strictObject({
  store_slug: StoreSlug, name: z.string().max(120), cuisines: z.array(z.string().max(40)).max(5), city: z.string().max(80),
  distance_km: z.number(), open_now: z.boolean(), closes_at_local: z.string().max(10).optional(),
  /** Closed now, opens at this local time within the hour; it cannot take an order before then. */
  opens_at_local: z.string().max(10).optional(),
  pickup_ready_in_min: z.number().int().optional(), delivery_available: z.boolean(),
  /** Added once per order on top of the dish prices; 0 when the restaurant pays it. */
  service_fee_cents: z.number().int(),
  price_level: z.number().int().optional(), badges: z.array(z.string().max(20)).max(3),
  matched_items: z.array(z.strictObject({ name: z.string().max(120), price_cents: z.number().int() })).max(3).optional(),
});

export const SearchRestaurantsOutput = z.strictObject({
  location_label: z.string().max(120),
  approximate: z.boolean(),
  results: z.array(RestaurantCard).max(10),
  next_cursor: z.string().max(200).optional(),
  empty_reason: z.enum(["NO_LIVE_STORES_NEARBY", "ALL_CLOSED", "NO_MATCH"]).optional(),
  /** NO_MATCH only: the nearest places that can take an order now. They do not match the words; say so. */
  nearby_open: z.array(RestaurantCard).max(3).optional(),
  /** Only when DJL Order isn't there yet: a page where the user can ask for one email when it opens (EC-003). */
  waitlist_url: z.url().max(200).optional(),
});

export const GetMenuInput = z.strictObject({
  store_slug: StoreSlug,
  /** Narrow a long menu: a category id from a previous call, or words to match item names. */
  category_id: Uuid.optional(),
  query: z.string().trim().min(1).max(60).optional(),
  /** Anything but MENU returns `ranked`: up to 10 dishes that can be ordered now, chosen from the whole menu. */
  sort: z.enum(["MENU", "PRICE_LOW", "PRICE_HIGH", "POPULAR"]).default("MENU"),
});

export const MenuEntry = z.strictObject({
  item_key: StableKey, name: z.string().max(120),
  /** The restaurant's own translation into the user's language, when there is one. The order uses `name`. */
  translated_name: z.string().max(120).optional(),
  price_cents: z.number().int(), available: z.boolean(),
  has_required_options: z.boolean(), short: z.string().max(80).optional(),
  /** In at least five accepted orders here in the last 30 days. Never a rating. */
  popular: z.literal(true).optional(),
});

/** A dish with the facts a recommendation may rest on. Nothing here is about taste or health. */
export const RankedMenuEntry = MenuEntry.extend({
  category: z.string().max(120), dietary_tags: z.array(z.string().max(30)).max(7).optional(),
  /** 0 not spicy … 3 very spicy, as the restaurant says; absent when it doesn't say. */
  spice_level: z.number().int().min(0).max(3).optional(),
});

export const GetMenuOutput = z.strictObject({
  store: z.strictObject({
    store_slug: StoreSlug, name: z.string().max(120), city: z.string().max(80), open_now: z.boolean(), ordering: StoreOrdering, opens_at: IsoInstant.optional(),
    accepts_pickup: z.boolean(), accepts_delivery: z.boolean(), prep_time_minutes: z.number().int(),
    /** Added once per order, on top of the menu prices; 0 when the customer doesn't pay it. */
    service_fee_cents: z.number().int().min(0),
  }),
  categories: z.array(z.strictObject({
    category_id: Uuid, name: z.string().max(120), served_now: z.boolean(), item_count: z.number().int(),
    items: z.array(MenuEntry).max(40),
  })).max(40),
  /** Only with a sort. Empty for POPULAR when no dish has had enough orders yet. */
  ranked: z.array(RankedMenuEntry).max(10).optional(),
  /** How `ranked` is ordered. */
  ranked_by: z.enum(["PRICE_LOW", "PRICE_HIGH", "POPULAR"]).optional(),
  /** True when items were left out to stay compact; call again with category_id or query. */
  truncated: z.boolean(),
  allergen_note: z.string().max(200),
});

export const GetMenuItemInput = z.strictObject({ store_slug: StoreSlug, item_key: StableKey });

export const GetMenuItemOutput = z.strictObject({
  item_key: StableKey, name: z.string().max(120), translated_name: z.string().max(120).optional(), description: z.string().max(600).nullable(), price_cents: z.number().int(),
  available: z.boolean(), max_quantity: z.number().int(),
  allergens: PublicAllergens, dietary_tags: z.array(z.string().max(30)).max(7),
  spice_level: z.number().int().min(0).max(3).optional(), popular: z.literal(true).optional(),
  option_groups: z.array(z.strictObject({
    group_key: StableKey, name: z.string().max(120), min: z.number().int(), max: z.number().int(), max_per_option: z.number().int(),
    /** This group counts only once an option that opens it is chosen (its opens_group_key): "combo" opens "drink". */
    only_when_opened: z.literal(true).optional(),
    options: z.array(z.strictObject({
      option_key: StableKey, name: z.string().max(120), price_delta_cents: z.number().int(), default: z.boolean(), available: z.boolean(),
      /** UNKNOWN: the restaurant has not said. Never read it as none. */
      allergens: PublicAllergens,
      opens_group_key: StableKey.optional(),
    })).max(50),
  })).max(20),
  allergen_note: z.string().max(200),
});
export type GetMenuItemOutput = z.infer<typeof GetMenuItemOutput>;
