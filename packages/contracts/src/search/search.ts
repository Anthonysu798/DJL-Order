// Store search wire shapes (specs/06 §5.1), shared by REST (POST /v1/search/stores) and the MCP tool.
// Location is coarse by design (AGENTS §5): postal code, a city/neighbourhood name, or lat/lng rounded to 2 decimals.
import { z } from "zod";

export const DietaryFilter = z.enum(["VEGAN", "VEGETARIAN", "HALAL", "KOSHER", "GLUTEN_FREE_INGREDIENTS", "NUT_FREE_KITCHEN_CLAIM"]);

export const SearchLocation = z.strictObject({
  postal_code: z.string().trim().regex(/^[A-Za-z]\d[A-Za-z](?:[ -]?\d[A-Za-z]\d)?$/).optional(),
  text: z.string().trim().min(2).max(120).optional(),
  lat: z.number().min(41).max(84).optional(),
  lng: z.number().min(-142).max(-52).optional(),
}).refine((l) => l.postal_code || l.text || (l.lat !== undefined && l.lng !== undefined), { message: "Give a postal code, a place name, or lat and lng" })
  .refine((l) => (l.lat === undefined) === (l.lng === undefined), { message: "lat and lng go together" });

export const SearchStoresRequest = z.strictObject({
  query: z.string().trim().min(1).max(80).optional(),
  location: SearchLocation,
  fulfillment: z.enum(["PICKUP", "DELIVERY", "EITHER"]).default("EITHER"),
  dietary: z.array(DietaryFilter).max(5).optional(),
  max_price_level: z.number().int().min(1).max(4).optional(),
  open_at: z.iso.datetime({ offset: true }).optional(),
  /** NEAREST: "the closest place", whatever ranks best. */
  sort: z.enum(["BEST_MATCH", "NEAREST"]).optional(),
  cursor: z.string().max(200).optional(),
  page_size: z.number().int().min(1).max(10).default(5),
});
export type SearchStoresRequest = z.infer<typeof SearchStoresRequest>;

export const SearchResult = z.strictObject({
  store_id: z.uuid(), slug: z.string(), name: z.string(), cuisines: z.array(z.string()), city: z.string(),
  distance_km: z.number(), open_now: z.boolean(), closes_at_local: z.string().optional(),
  /** EC-004: closed now, opens within the hour. Not orderable yet. */
  opens_at_local: z.string().optional(),
  pickup: z.strictObject({ available: z.boolean(), ready_in_min: z.number().int().optional() }),
  delivery: z.strictObject({
    available: z.boolean(),
    eta_min_range: z.tuple([z.number().int(), z.number().int()]).optional(),
    fee_estimate_cents_range: z.tuple([z.number().int(), z.number().int()]).optional(),
  }),
  /** DJL Order's fee per order that the customer pays; 0 when the restaurant pays it (S4). Not in any dish price. */
  service_fee_cents: z.number().int().min(0),
  price_level: z.number().int().min(1).max(4).optional(),
  rating: z.strictObject({ avg: z.number(), count: z.number().int() }).optional(),
  matched_items: z.array(z.strictObject({ item_id: z.uuid(), name: z.string(), price_cents: z.number().int() })).max(3).optional(),
  badges: z.array(z.enum(["IN_STORE_PRICES", "NEW", "POPULAR"])),
  /** REST only, for the website's photo cards; no MCP tool sends them. An https address on our photo host
   * (catalog/photoUrl.ts), or null when the restaurant has no photo or its address is not one we show. */
  cover_image_url: z.string().max(2_048).nullable().optional(),
  logo_url: z.string().max(2_048).nullable().optional(),
});
export type SearchResult = z.infer<typeof SearchResult>;

export const SearchStoresResponse = z.strictObject({
  location_resolved: z.strictObject({ label: z.string(), postal_prefix: z.string(), approximate: z.boolean() }),
  results: z.array(SearchResult),
  next_cursor: z.string().optional(),
  empty_reason: z.enum(["NO_LIVE_STORES_NEARBY", "ALL_CLOSED", "NO_MATCH"]).optional(),
  /** NO_MATCH only: the nearest places that can take an order now, so the user has somewhere to go (06 §5.1). */
  nearby_open: z.array(SearchResult).max(3).optional(),
  ranking_version: z.string(),
});
export type SearchStoresResponse = z.infer<typeof SearchStoresResponse>;
