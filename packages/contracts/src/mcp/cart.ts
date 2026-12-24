// Cart, quote and checkout tools (specs/06 §5.4–5.9). Amounts are server values; agents show them, never recompute.
import { z } from "zod";
import { LocaleCode } from "../locale/index.ts";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { StableKey } from "../catalog/index.ts";
import { CartOperation, CartWarningCode, FulfillmentWire, LineAllergens, QuoteHash, TipInput } from "../cart/index.ts";
import { CartTokenInput, IdempotencyKeyInput, StoreSlug } from "./common.ts";

export const McpLocale = LocaleCode;
export type McpLocale = z.infer<typeof McpLocale>;

/** A [low, high] pair as a fixed-length array, not z.tuple: tuples emit `items: false`, which some hosts reject
 * (Inspector --strict portability). The wire value is unchanged: a two-element integer array. */
const IntRange = z.array(z.number().int().min(0)).length(2);

/** Identifies a cart: linked users by cart_id alone; guests also pass the cart_token from create_cart. */
const CartRef = { cart_id: Uuid, cart_token: CartTokenInput.optional() };

export const CreateCartInput = z.strictObject({
  store_slug: StoreSlug,
  fulfillment: FulfillmentWire.optional(),
  idempotency_key: IdempotencyKeyInput.optional(),
});

export const McpCartLine = z.strictObject({
  line_id: Uuid, item_key: StableKey, name: z.string().max(120), quantity: z.number().int(),
  options: z.array(z.strictObject({ name: z.string().max(120), price_delta_cents: z.number().int() })).max(30),
  line_subtotal_cents: z.number().int(), for_person: z.string().max(40).optional(), allergens: LineAllergens, available: z.boolean(),
});

export const McpCart = z.strictObject({
  cart_id: Uuid,
  store_slug: StoreSlug,
  store_name: z.string().max(120),
  status: z.enum(["OPEN", "LOCKED", "CONVERTED", "ABANDONED", "EXPIRED"]),
  revision: z.number().int(),
  fulfillment: FulfillmentWire.nullable(),
  cutlery: z.boolean(),
  lines: z.array(McpCartLine).max(50),
  subtotal_cents: z.number().int(),
  item_count: z.number().int(),
  expires_at: IsoInstant,
  menu_changed_since_added: z.boolean(),
  warnings: z.array(z.strictObject({ code: CartWarningCode, line_id: Uuid.optional() })).max(20),
  next_step_hint: z.string().max(200),
});
export type McpCart = z.infer<typeof McpCart>;

export const CreateCartOutput = McpCart.extend({
  /** Guests only, returned once: pass it with every later call for this cart. */
  cart_token: CartTokenInput.optional(),
});

export const UpdateCartInput = z.strictObject({
  ...CartRef,
  expected_revision: z.number().int().min(0),
  operations: z.array(CartOperation).min(1).max(20).optional(),
  /** Include cutlery and napkins. Off unless the user asks; never changes the price. */
  cutlery: z.boolean().optional(),
  idempotency_key: IdempotencyKeyInput.optional(),
});

export const GetCartInput = z.strictObject(CartRef);

export const FulfillmentOptionsInput = z.strictObject({
  ...CartRef,
  address_id: Uuid.optional(),
  postal_code: z.string().trim().regex(/^[A-Za-z]\d[A-Za-z](?:[ -]?\d[A-Za-z]\d)?$/).optional(),
  /** Language of the text the user reads; mirror the user's language. Defaults to the host's locale, else en-CA. */
  locale: McpLocale.optional(),
});

export const FulfillmentOptionsOutput = z.strictObject({
  pickup: z.strictObject({ available: z.boolean(), ready_at_estimate: IsoInstant.optional(),
    /** The same moment on the restaurant's clock, in the user's language: say this one. */
    ready_at_local: z.string().max(20).optional(),
    store_area: z.string().max(120), store_address: z.string().max(200).optional() }),
  delivery: z.strictObject({
    available: z.boolean(),
    precision: z.enum(["EXACT", "ESTIMATE"]),
    reason_if_unavailable: z.enum(["OUT_OF_ZONE", "NO_COURIERS", "STORE_PICKUP_ONLY", "NEEDS_ADDRESS", "NOT_AVAILABLE_YET"]).optional(),
    /** At most 2 (05 §3.3). EXACT options carry an id for quote_order; ESTIMATE options carry a fee range. */
    options: z.array(z.strictObject({
      delivery_option_id: Uuid.optional(),
      label: z.string().max(80),
      /** RESTAURANT: its own driver. COURIER: a delivery company. */
      delivered_by: z.enum(["RESTAURANT", "COURIER"]),
      customer_fee_cents: z.number().int().min(0).optional(),
      customer_fee_range_cents: IntRange.optional(),
      eta_min_range: IntRange,
      expires_at: IsoInstant.optional(),
    })).max(2).optional(),
    /** Deep link for a linked user to add an address on the website (never collected in chat). */
    add_address_url: z.string().url().max(300).optional(),
  }),
});

export type FulfillmentOptionsOutput = z.infer<typeof FulfillmentOptionsOutput>;

export const QuoteOrderInput = z.strictObject({
  ...CartRef,
  expected_revision: z.number().int().min(0),
  fulfillment: FulfillmentWire,
  /** From get_fulfillment_options (EXACT). Omit for delivery without a saved address: the quote is PROVISIONAL. */
  delivery_option_id: Uuid.optional(),
  tip: TipInput.optional(),
  /** Language of display_text; mirror the user's language. Defaults to the host's locale, else en-CA. */
  locale: McpLocale.optional(),
  idempotency_key: IdempotencyKeyInput.optional(),
});

export const QuoteOrderOutput = z.strictObject({
  quote_id: Uuid,
  quote_hash: QuoteHash,
  quote_kind: z.enum(["FINAL", "PROVISIONAL"]),
  expires_at: IsoInstant,
  lines: z.array(z.strictObject({ name: z.string().max(120), quantity: z.number().int(), options_text: z.string().max(400), amount_cents: z.number().int() })).max(50),
  subtotal_cents: z.number().int(),
  discount_cents: z.number().int(),
  service_fee_cents: z.number().int(),
  service_fee_payer: z.enum(["CUSTOMER", "RESTAURANT", "NONE"]),
  delivery_fee_cents: z.number().int(),
  /** PROVISIONAL delivery only: the fee range; delivery_fee_cents (and the total) use the high end. */
  delivery_fee_range_cents: IntRange.optional(),
  tax_cents: z.number().int(),
  tax_label: z.string().max(40),
  tip_cents: z.number().int(),
  /** The person's DJL credit, taken off the full price; absent when none is used. total_cents is what is left to pay. */
  credit_cents: z.number().int().optional(),
  total_cents: z.number().int(),
  currency: z.literal("CAD"),
  estimated_ready_at: IsoInstant.nullable(),
  /** The same moment on the restaurant's clock, in the user's language. */
  ready_at_local: z.string().max(20).optional(),
  price_promise: z.string().max(120),
  /** Pre-formatted breakdown in the requested locale: show it verbatim. */
  display_text: z.string().max(2_000),
});
export type QuoteOrderOutput = z.infer<typeof QuoteOrderOutput>;

export const CreateCheckoutLinkInput = z.strictObject({
  ...CartRef,
  quote_id: Uuid,
  quote_hash: QuoteHash,
  /** The user's language: the checkout page opens in it and order texts use it. Defaults to the host's locale. */
  locale: McpLocale.optional(),
  idempotency_key: IdempotencyKeyInput.optional(),
});

export const CreateCheckoutLinkOutput = z.strictObject({
  checkout_id: Uuid,
  checkout_url: z.string().url().max(300),
  expires_at: IsoInstant,
  total_cents: z.number().int(),
  store_name: z.string().max(120),
  instructions: z.string().max(200),
});
