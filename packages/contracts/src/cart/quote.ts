// Quote shapes (specs/03 §2, §4; 06 §5.8). All amounts are integer cents computed by @maple/domain pricing;
// clients and agents display them verbatim and never recompute (AGENTS §5 Money).
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { FulfillmentWire } from "./cart.ts";

const Cents = z.number().int().min(0);

export const TipInput = z.union([
  z.strictObject({ percent: z.union([z.literal(0), z.literal(10), z.literal(15), z.literal(18), z.literal(20)]) }),
  z.strictObject({ amount_cents: z.number().int().min(0).max(20_000) }),
]);
export type TipInput = z.infer<typeof TipInput>;

export const CreateQuoteBody = z.strictObject({
  expected_revision: z.number().int().min(0),
  fulfillment: FulfillmentWire,
  tip: TipInput.optional(),
  /** EXACT courier option from fulfillment options (06 §5.7). DELIVERY without it → PROVISIONAL quote (fee range). */
  delivery_option_id: Uuid.optional(),
});
export type CreateQuoteBody = z.infer<typeof CreateQuoteBody>;

export const TaxTypeWire = z.enum(["GST", "HST", "QST", "PST"]);
export const TaxBreakdownWire = z.strictObject({ type: TaxTypeWire, rate_ppm: z.number().int().min(0).max(1_000_000), base_cents: Cents, tax_cents: Cents });

export const QuoteLineView = z.strictObject({
  name: z.string().max(120),
  quantity: z.number().int().min(1).max(99),
  options_text: z.string().max(400),
  amount_cents: Cents,
  tax_cents: Cents,
});

/** SHA-256 over RFC 8785 canonical JSON of the quote body, lower-case hex (QUOTE-002). */
export const QuoteHash = z.string().regex(/^[0-9a-f]{64}$/);

export const QuoteView = z.strictObject({
  quote_id: Uuid,
  quote_hash: QuoteHash,
  /** PROVISIONAL = delivery address not known yet: priced at the top of the fee range, never payable (06 §5.7). */
  quote_kind: z.enum(["FINAL", "PROVISIONAL"]),
  expires_at: IsoInstant,
  fulfillment: FulfillmentWire,
  lines: z.array(QuoteLineView).max(50),
  subtotal_cents: Cents,
  discount_cents: Cents,
  service_fee_cents: Cents,
  service_fee_payer: z.enum(["CUSTOMER", "RESTAURANT", "NONE"]),
  delivery_fee_cents: Cents,
  /** PROVISIONAL only: the customer delivery fee range [low, high]; delivery_fee_cents is the high end. */
  delivery_fee_range_cents: z.tuple([Cents, Cents]).optional(),
  tax_cents: Cents,
  tax_breakdown: z.array(TaxBreakdownWire).max(4),
  tip_cents: Cents,
  /** A DJL Order credit, taken off the full price: total_cents is what is left to pay. Absent when there is none. */
  credit_cents: z.number().int().min(1).max(500).optional(),
  total_cents: z.number().int().min(1),
  currency: z.literal("CAD"),
  estimated_ready_at: IsoInstant.nullable(),
});
export type QuoteView = z.infer<typeof QuoteView>;

/** QUOTE-007: what changed between two quotes; any increase needs a fresh confirmation from the customer. */
export const QuoteDiff = z.strictObject({
  changed: z.boolean(),
  increased: z.boolean(),
  total_before_cents: Cents,
  total_after_cents: Cents,
  fields: z.array(z.enum(["lines", "service_fee", "delivery_fee", "tax", "tip", "discount", "credit"])),
});
export type QuoteDiff = z.infer<typeof QuoteDiff>;
