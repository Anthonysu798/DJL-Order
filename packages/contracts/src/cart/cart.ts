// Cart REST + MCP shapes (specs/03 §1, §6; 06 §5.4–5.6). Items and options are referenced by stable_key, the same
// keys the public menu exposes and that survive menu re-publishes (CART-009). Merchant text arrives as data fields only.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { AllergenWire, StableKey } from "../catalog/index.ts";

export const FulfillmentWire = z.enum(["PICKUP", "DELIVERY"]);
export const CartStatusWire = z.enum(["OPEN", "LOCKED", "CONVERTED", "ABANDONED", "EXPIRED"]);

export const CartOptionInput = z.strictObject({
  group_key: StableKey,
  option_key: StableKey,
  quantity: z.number().int().min(1).max(10).default(1),
});

const LineText = { special_instructions: z.string().max(140).optional(), for_person: z.string().max(40).optional() };

export const CartOperation = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("add"), item_key: StableKey, quantity: z.number().int().min(1).max(99), options: z.array(CartOptionInput).max(30).default([]), ...LineText }),
  z.strictObject({ op: z.literal("set_quantity"), line_id: Uuid, quantity: z.number().int().min(0).max(99) }),
  z.strictObject({ op: z.literal("replace_options"), line_id: Uuid, options: z.array(CartOptionInput).max(30) }),
  z.strictObject({ op: z.literal("remove"), line_id: Uuid }),
  z.strictObject({ op: z.literal("set_fulfillment"), fulfillment: FulfillmentWire }),
  z.strictObject({ op: z.literal("set_kitchen_note"), note: z.string().max(200).nullable() }),
]);
export type CartOperation = z.infer<typeof CartOperation>;
export type CartOptionInput = z.infer<typeof CartOptionInput>;

export const CreateCartBody = z.strictObject({ store_slug: z.string().min(1).max(60), fulfillment: FulfillmentWire.optional() });
export const UpdateCartBody = z.strictObject({ expected_revision: z.number().int().min(0), operations: z.array(CartOperation).min(1).max(20).optional(),
  /** Cutlery and napkins (S7). Not part of the price: alone it changes neither the revision nor the quote. */
  cutlery: z.boolean().optional() });
export type CreateCartBody = z.infer<typeof CreateCartBody>;
export type UpdateCartBody = z.infer<typeof UpdateCartBody>;

export const CartWarningCode = z.enum([
  "ITEM_PRICE_CHANGED", "ITEM_REMOVED_UNAVAILABLE", "OPTION_DEFAULTED", "NEAR_MAX_ORDER", "NOTE_SANITIZED", "CART_REPLACED",
]);
export const CartWarning = z.strictObject({ code: CartWarningCode, line_id: Uuid.optional() });

/** The dish and its chosen options together. `not_stated`: the restaurant said nothing about part of it; never read it as none. */
export const LineAllergens = z.strictObject({ contains: z.array(AllergenWire).max(12), not_stated: z.boolean() });
export type LineAllergens = z.infer<typeof LineAllergens>;

export const CartLineOptionView = z.strictObject({
  group_key: StableKey, option_key: StableKey, name: z.string().max(120), quantity: z.number().int(), price_delta_cents: z.number().int(),
});
export const CartLineView = z.strictObject({
  line_id: Uuid,
  item_key: StableKey,
  name: z.string().max(120),
  quantity: z.number().int().min(1).max(99),
  options: z.array(CartLineOptionView),
  unit_price_cents: z.number().int().min(0),
  line_subtotal_cents: z.number().int().min(0),
  special_instructions: z.string().nullable(),
  for_person: z.string().nullable(),
  allergens: LineAllergens,
  /** false when the item or a chosen option is sold out / removed; the line stays for display but blocks quoting. */
  available: z.boolean(),
});

export const CartView = z.strictObject({
  cart_id: Uuid,
  store: z.strictObject({ slug: z.string(), name: z.string(), /** IANA zone, for times shown to people. */ timezone: z.string().max(64).optional() }),
  status: CartStatusWire,
  revision: z.number().int().min(0),
  fulfillment: FulfillmentWire.nullable(),
  kitchen_note: z.string().nullable(),
  /** Asked for by the customer; off until they do (S7). */
  cutlery: z.boolean(),
  lines: z.array(CartLineView).max(50),
  subtotal_cents: z.number().int().min(0),
  item_count: z.number().int().min(0),
  expires_at: IsoInstant,
  menu_changed_since_added: z.boolean(),
  warnings: z.array(CartWarning),
});
export type CartView = z.infer<typeof CartView>;
export type CartLineView = z.infer<typeof CartLineView>;

/** Guests receive the cart token once; it is stored only as an HMAC (06 §4) and authorizes this one cart. */
export const CreateCartResponse = z.strictObject({ cart: CartView, cart_token: z.string().length(43).optional() });
export type CreateCartResponse = z.infer<typeof CreateCartResponse>;
