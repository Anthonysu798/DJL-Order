// Checkout link → page → payment (specs/03 §5, §6; 04 §4). No PSP secret ever appears in these shapes except the
// Checkout Session client secret returned to the page that owns the checkout cookie.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { QuoteDiff, QuoteHash, QuoteView, TipInput } from "./quote.ts";
import { LocaleCode } from "../locale/index.ts";

export const CheckoutStatusWire = z.enum(["OPEN", "AWAITING_PAYMENT", "COMPLETED", "EXPIRED", "ABANDONED", "SUPERSEDED"]);

export const CreateCheckoutBody = z.strictObject({
  quote_id: Uuid,
  quote_hash: QuoteHash,
  /** Language of the conversation or page: the link opens in it and order messages use it (07 §8). */
  locale: LocaleCode.optional(),
});
export type CreateCheckoutBody = z.infer<typeof CreateCheckoutBody>;

export const CreateCheckoutResponse = z.strictObject({
  checkout_id: Uuid,
  /** https://<web>/c/<id>#k=<one-time key>; the key rides in the fragment so it never reaches server logs (03 §5.1). */
  checkout_url: z.string().url().max(300),
  expires_at: IsoInstant,
  total_cents: z.number().int().min(1),
  store_name: z.string(),
});
export type CreateCheckoutResponse = z.infer<typeof CreateCheckoutResponse>;

/** 32 random bytes, base64url without padding. */
export const CheckoutLinkKey = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const OpenCheckoutBody = z.strictObject({ key: CheckoutLinkKey });

const Name = z.string().trim().min(1).max(40);
export const CheckoutContactBody = z.strictObject({
  email: z.email().max(254),
  /** E.164; recommended for pickup, required for delivery (03 §5.2 step 2). */
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/).nullable(),
  first_name: Name,
  last_initial: z.string().trim().regex(/^\p{L}$/u),
  /** CASL: a separate, unchecked-by-default opt-in (CHK-007). */
  marketing_opt_in: z.boolean().default(false),
  /** Language the page is shown in; receipts and order texts use it (07 §8, LEGAL-006). */
  locale: LocaleCode.optional(),
});
export type CheckoutContactBody = z.infer<typeof CheckoutContactBody>;

export const CheckoutTipBody = z.strictObject({ tip: TipInput });

export const CheckoutCutleryBody = z.strictObject({ cutlery: z.boolean() });

export const AddressProvince = z.enum(["ON", "QC", "BC", "AB", "MB", "SK", "NS", "NB", "NL", "PE", "YT", "NT", "NU"]);

/** POST /v1/checkouts/{id}/address (03 §5.2 step 3). Entered only on our page, never in chat (06 §5.7). */
export const CheckoutAddressBody = z.strictObject({
  line1: z.string().trim().min(3).max(120),
  /** Unit, suite or buzzer. */
  line2: z.string().trim().max(40).nullable().default(null),
  city: z.string().trim().min(1).max(60),
  province: AddressProvince,
  postal_code: z.string().trim().regex(/^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/),
  /** Drop-off notes for the courier, ≤ 280 after cleaning (05 §4.2). */
  notes: z.string().max(400).nullable().default(null),
  leave_at_door: z.boolean().default(false),
  /** Save to the signed-in account (default off for guests; ignored for them). */
  save: z.boolean().default(false),
});
export type CheckoutAddressBody = z.infer<typeof CheckoutAddressBody>;

/** What the page shows back: never the street line, only where it goes and how it was placed. */
export const CheckoutDeliveryView = z.strictObject({
  needs_address: z.boolean(),
  /** "Unit 4 · M5V 2T6, Toronto" style summary of the confirmed address; null until set. */
  summary: z.string().max(120).nullable(),
  leave_at_door: z.boolean(),
  eta_min_range: z.tuple([z.number().int().min(0), z.number().int().min(0)]).nullable(),
});
export type CheckoutDeliveryView = z.infer<typeof CheckoutDeliveryView>;

export const PaymentProviderWire = z.enum(["stripe", "mock"]);

export const CheckoutReview = z.strictObject({
  checkout_id: Uuid,
  status: CheckoutStatusWire,
  store: z.strictObject({ name: z.string(), slug: z.string(), pickup_instructions: z.string().nullable(), timezone: z.string().max(64) }),
  /** Who sells the food, shown before Pay (S6): the restaurant's legal name, address and phone. */
  seller: z.strictObject({ legal_name: z.string().max(200), address: z.string().max(300), phone: z.string().max(20) }),
  /** Cutlery and napkins asked for (S7). */
  cutlery: z.boolean(),
  quote: QuoteView,
  expires_at: IsoInstant,
  needs_contact: z.boolean(),
  /** DELIVERY checkouts only (null for pickup). */
  delivery: CheckoutDeliveryView.nullable().optional(),
  /** Only what the customer typed, masked for display (no full email/phone in a GET body). */
  contact: z.strictObject({ display_name: z.string(), email_masked: z.string() }).nullable(),
  livemode: z.boolean(),
  order_id: Uuid.nullable(),
  /** The order's short code ("K7P-2QX"), the same one the restaurant sees; null until the order exists. */
  order_code: z.string().regex(/^[0-9A-Z]{3}-[0-9A-Z]{3}$/).nullable(),
  channel: z.enum(["CHATGPT", "CLAUDE", "OTHER_MCP", "WEB", "APP"]),
  /** Once the order exists: the order-scoped tracking capability for `/o/{order_id}#t=` (never put in a query string). */
  tracking_token: z.string().max(100).nullable().optional(),
  /**
   * EC-071, while the checkout awaits payment. true: the card step went through at the provider and the order is on its
   * way, never offer to pay again. false: the provider says it is still unpaid. Absent: not known.
   */
  payment_received: z.boolean().optional(),
  /** EC-243: the customer had paid, and the restaurant could no longer take the order. Nothing was charged. Never says why. */
  not_taken: z.literal(true).optional(),
});
export type CheckoutReview = z.infer<typeof CheckoutReview>;

export const PayCheckoutResponse = z.strictObject({
  provider: PaymentProviderWire,
  client_secret: z.string().min(10).max(400),
  /** Connected account the Checkout Session lives on (direct charge); Stripe.js is initialised with it. */
  stripe_account_id: z.string().max(64).nullable(),
  publishable_key: z.string().max(200).nullable(),
  total_cents: z.number().int().min(1),
  livemode: z.boolean(),
});
export type PayCheckoutResponse = z.infer<typeof PayCheckoutResponse>;

export const RefreshCheckoutResponse = z.strictObject({ review: CheckoutReview, diff: QuoteDiff });
export type RefreshCheckoutResponse = z.infer<typeof RefreshCheckoutResponse>;
