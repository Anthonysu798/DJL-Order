// The customer's receipt (07 UX-007/008) and "Order again" on the website. Amounts are what was charged, never recomputed.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { CartView, FulfillmentWire } from "../cart/index.ts";
import { CardBrand, ChargedState, OrderStatusOutput, ReorderChange } from "../mcp/index.ts";

const Cents = z.number().int().min(0);

/** The card a customer paid with, shown to them only: "Visa ••4242" (07 UX-007). */
export const PaidCard = z.strictObject({ brand: CardBrand, last4: z.string().regex(/^\d{4}$/) });
export type PaidCard = z.infer<typeof PaidCard>;

/** The order page's status: what assistants get, plus the card once it is charged and a DJL credit that was used. */
export const TrackedOrderStatus = OrderStatusOutput.extend({ card: PaidCard.optional(), credit_cents: z.number().int().min(1).max(500).optional(), courier_url: z.url({ protocol: /^https$/ }).max(500).optional() });
export type TrackedOrderStatus = z.infer<typeof TrackedOrderStatus>;

export const OrderReceipt = z.strictObject({
  order_id: Uuid, short_code: z.string().max(12), placed_at: IsoInstant, store_timezone: z.string().max(64), fulfillment: z.enum(["PICKUP", "DELIVERY"]),
  /** The restaurant is the seller and collects the tax (04 §3.1). */
  seller: z.strictObject({
    store_name: z.string().max(120), legal_name: z.string().max(200), gst_hst_number: z.string().max(40).nullable(), qst_number: z.string().max(40).nullable(),
    address: z.string().max(300), phone: z.string().max(20).nullable(),
  }),
  lines: z.array(z.strictObject({
    name: z.string().max(120), quantity: z.number().int().min(0), /** Taken off by the restaurant and not charged. */ removed: z.number().int().min(0),
    line_cents: Cents, options: z.array(z.string().max(140)).max(60),
  })).max(100),
  subtotal_cents: Cents, discount_cents: Cents, service_fee_cents: Cents, delivery_fee_cents: Cents, tax_cents: Cents, tip_cents: Cents,
  /** Paid by DJL Order, not by the card (M11 §4.3). Absent when there was none. */
  credit_cents: z.number().int().min(1).max(500).optional(), total_cents: Cents,
  taxes: z.array(z.strictObject({ type: z.string().max(12), rate_ppm: z.number().int(), tax_cents: Cents })).max(4),
  refunds: z.array(z.strictObject({ amount_cents: Cents, at: IsoInstant })).max(50),
  charged: ChargedState, card: PaidCard.optional(), test_order: z.boolean(),
  /** The terms agreed to at Pay; null on orders from before we kept it (S6). */
  terms_version: z.string().max(20).nullable(),
});
export type OrderReceipt = z.infer<typeof OrderReceipt>;

export const WebReorderResult = z.strictObject({ cart: CartView, changes: z.array(ReorderChange).max(50), modes: z.array(FulfillmentWire).max(2) });
export type WebReorderResult = z.infer<typeof WebReorderResult>;
