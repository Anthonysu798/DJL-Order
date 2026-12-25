// Public menu read: GET /v1/stores/{slug}/menu (specs/02 §12, §4, §6; 06 §5.2 shape; CAT-010, AT-005, AT-008).
// Merchant text here is data, sanitized at write time (02 §8), and sits only in data-named fields.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { AllergenWire, DietaryTagWire, NameI18nWire, ServiceWindowWire, StableKey } from "./menuWire.ts";

/** i18n key for "Allergen info is provided by the restaurant and may be incomplete. Cross-contact is possible." */
export const ALLERGEN_DISCLAIMER_KEY = "catalog.allergens.disclaimer";

export const UnavailableReason = z.enum(["SOLD_OUT", "NOT_SERVED_NOW"]);
/** NULL allergens are UNKNOWN, never an empty list (CAT-010); [] = declared none of the priority allergens. */
export const PublicAllergens = z.union([z.array(AllergenWire).max(12), z.literal("UNKNOWN")]);

export const PublicOption = z.strictObject({
  stable_key: StableKey, name: z.string().max(120), name_i18n: NameI18nWire.optional(), price_delta_cents: z.number().int().min(-5_000).max(10_000),
  is_default: z.boolean(), available: z.boolean(), allergens: PublicAllergens, nested_group_key: StableKey.nullable(),
});

export const PublicGroup = z.strictObject({
  stable_key: StableKey, name: z.string().max(120), name_i18n: NameI18nWire.optional(),
  min_select: z.number().int().min(0).max(50), max_select: z.number().int().min(1).max(50),
  max_qty_per_option: z.number().int().min(1).max(10),
  options: z.array(PublicOption).max(50),
});

export const PublicItem = z.strictObject({
  stable_key: StableKey,
  name: z.string().max(120),
  /** Only when the restaurant typed them. Orders and tickets keep `name`. */
  name_i18n: NameI18nWire.optional(),
  description_short: z.string().max(140).nullable(),
  description: z.string().max(600).nullable(),
  price_cents: z.number().int().min(0).max(100_000),
  /** On the REST menu: only an address on our photo host, otherwise null (photoUrl.ts). */
  image_url: z.string().max(2_048).nullable(),
  available: z.boolean(),
  unavailable_reason: UnavailableReason.nullable(),
  has_required_options: z.boolean(),
  group_keys: z.array(StableKey).max(20),
  dietary_tags: z.array(DietaryTagWire).max(7),
  allergens: PublicAllergens,
  spice_level: z.number().int().min(0).max(3).nullable(),
  /** 1 = in the most orders here lately. Absent for a dish without enough orders to say (EC-239). */
  popular_rank: z.number().int().min(1).max(5).optional(),
  max_qty_per_order: z.number().int().min(1).max(99),
});

export const PublicCategory = z.strictObject({
  category_id: Uuid,
  name: z.string().max(120),
  name_i18n: NameI18nWire.optional(),
  /** Store-local hours this category is served; left out when always. */
  available_windows: z.array(ServiceWindowWire).max(14).optional(),
  /** false outside the category's service windows (items then carry NOT_SERVED_NOW). */
  served_now: z.boolean(),
  items: z.array(PublicItem).max(1_000),
});

/** Whether an order placed now would be taken (EC-005, EC-010): the one field to read before offering to order. */
export const StoreOrdering = z.enum(["OPEN", "CLOSED", "CLOSING_SOON", "PAUSED", "NOTHING_AVAILABLE"]);
export type StoreOrdering = z.infer<typeof StoreOrdering>;

export const PublicStoreBasics = z.strictObject({
  slug: z.string().max(60), name: z.string().max(120), city: z.string().max(80), province: z.string().max(2),
  timezone: z.string().max(64), status: z.enum(["LIVE", "PAUSED"]), open_now: z.boolean(),
  ordering: StoreOrdering,
  /** When a closed store opens next; null when open or unknown. */
  opens_at: IsoInstant.nullable(),
  accepts_pickup: z.boolean(), accepts_delivery: z.boolean(), prep_time_minutes: z.number().int().min(0).max(240),
  /** DJL Order's fee the customer pays on top, per order; 0 when they don't pay it (S4). */
  service_fee_cents: z.number().int().min(0),
  /** The restaurant's own public address, where a pickup order is collected. */
  address: z.string().max(200).optional(),
  /** REST only, for the website; left out of what MCP tools send. An https address on our photo host (photoUrl.ts), or null. */
  cover_image_url: z.string().max(2_048).nullable().optional(),
  logo_url: z.string().max(2_048).nullable().optional(),
});

export const PublicMenuResponse = z.strictObject({
  store: PublicStoreBasics,
  /** Opaque to clients; carts pin it (CAT-003). */
  menu_version_id: Uuid,
  categories: z.array(PublicCategory).max(100),
  groups: z.array(PublicGroup).max(200),
  allergen_disclaimer: z.literal(ALLERGEN_DISCLAIMER_KEY),
});

export type PublicItem = z.infer<typeof PublicItem>;
export type PublicOption = z.infer<typeof PublicOption>;
export type PublicGroup = z.infer<typeof PublicGroup>;
export type PublicCategory = z.infer<typeof PublicCategory>;
export type PublicStoreBasics = z.infer<typeof PublicStoreBasics>;
export type PublicMenuResponse = z.infer<typeof PublicMenuResponse>;
