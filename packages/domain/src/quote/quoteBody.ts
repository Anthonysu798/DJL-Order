// QUOTE-001/002: the immutable quote body. Everything a checkout charges is in here, JSON-safe, so the same inputs
// always produce the same canonical bytes. Core hashes `canonicalJson(body)` with SHA-256 (domain has no crypto).
import { DomainError } from "../errors.ts";
import { toJsonCents, type Cents } from "../money/index.ts";
import type { QuoteLineSource } from "../cart/index.ts";
import type { CourierBilledTo, Fulfillment, PricedQuote } from "../pricing/index.ts";
import type { TaxLine } from "../tax/index.ts";

export type ServiceFeePayer = "CUSTOMER" | "RESTAURANT" | "NONE";

export interface QuoteBodyInput {
  readonly cartId: string;
  readonly cartRevision: number;
  readonly storeId: string;
  readonly menuVersionId: string;
  readonly fulfillment: Fulfillment;
  readonly feePolicyId: string;
  readonly serviceFeePayer: ServiceFeePayer;
  readonly deliveryQuoteId: string | null;
  readonly lines: readonly QuoteLineSource[];
  readonly priced: PricedQuote;
  readonly expiresAt: Date;
  readonly estimatedReadyAt: Date | null;
  /** Required for DELIVERY (05 §3.4): what the courier fee is made of, so dispatch can apply the drift rule (EC-121). */
  readonly delivery?: QuoteDeliveryInput | null;
}

export interface QuoteDeliveryInput {
  /** PROVISIONAL = no address yet: priced at the top of the range, never payable (06 §5.7). */
  readonly kind: "FINAL" | "PROVISIONAL";
  readonly providerFeeCents: Cents;
  readonly restaurantSubsidyCents: Cents;
  /** Customer fee range [low, high], PROVISIONAL only. */
  readonly feeRangeCents: readonly [Cents, Cents] | null;
  readonly billedTo?: CourierBilledTo;
}

export interface QuoteBodyDelivery {
  readonly kind: "FINAL" | "PROVISIONAL";
  readonly provider_fee_cents: number;
  readonly restaurant_subsidy_cents: number;
  readonly fee_range_cents: readonly [number, number] | null;
  /** Only when the courier company bills the restaurant (M11 §4.6), so every other hash stays as it was. */
  readonly billed_to?: "RESTAURANT";
}

export interface QuoteBodyLine {
  readonly line_id: string;
  readonly item_key: string;
  readonly name: string;
  readonly qty: number;
  readonly options: readonly { readonly group_key: string; readonly option_key: string; readonly name: string; readonly qty: number; readonly price_delta_cents: number }[];
  readonly instructions: string | null;
  readonly for_person: string | null;
  readonly unit_cents: number;
  readonly subtotal_cents: number;
  readonly discount_cents: number;
  readonly tax_cents: number;
}

export interface QuoteTaxRow {
  readonly type: TaxLine["type"];
  readonly rate_ppm: number;
  readonly base_cents: number;
  readonly tax_cents: number;
}

export interface QuoteBody {
  readonly v: 1;
  readonly cart_id: string;
  readonly cart_revision: number;
  readonly store_id: string;
  readonly menu_version_id: string;
  readonly fulfillment: Fulfillment;
  readonly fee_policy_id: string;
  readonly service_fee_payer: ServiceFeePayer;
  readonly delivery_quote_id: string | null;
  readonly tax_rules_version: string;
  readonly lines: readonly QuoteBodyLine[];
  readonly subtotal_cents: number;
  readonly discount_cents: number;
  readonly service_fee_cents: number;
  readonly delivery_fee_cents: number;
  readonly tax_cents: number;
  readonly tax_breakdown: readonly QuoteTaxRow[];
  readonly tip_cents: number;
  readonly total_cents: number;
  /** What the platform keeps from the restaurant's charge (04 §3); never shown to customers. */
  readonly application_fee_cents: number;
  readonly currency: "CAD";
  readonly expires_at: string;
  readonly estimated_ready_at: string | null;
  /** DELIVERY quotes only (absent on pickup, so pickup hashes are unchanged). */
  readonly delivery?: QuoteBodyDelivery;
  /** A DJL Order credit (M11 §4.3), only when there is one, so every other hash stays as it was. `total_cents` is what is
   *  left to pay; the lines, taxes and fees above keep their full amounts. */
  readonly credit_cents?: number;
  /** The part our fee can't cover, owed to the restaurant once the card is charged. Never shown to customers. */
  readonly credit_owed_cents?: number;
}

/** Who the courier company bills for this order, fixed when it was priced. Quotes from before M11 say nothing: DJL Order. */
export function courierBilledTo(body: Pick<QuoteBody, "delivery">): CourierBilledTo {
  return body.delivery?.billed_to ?? "PLATFORM";
}

/** FINAL unless a delivery quote was priced without an address. */
export function quoteKind(body: QuoteBody): "FINAL" | "PROVISIONAL" {
  return body.delivery?.kind ?? "FINAL";
}

/** Sums per-line tax rows into one row per (type, rate): "HST 13%" on the receipt, not one row per cup. */
export function aggregateTax(lines: readonly TaxLine[]): QuoteTaxRow[] {
  const rows = new Map<string, { type: TaxLine["type"]; ratePpm: bigint; base: Cents; tax: Cents }>();
  for (const line of lines) {
    const key = `${line.type}:${line.ratePpm}`;
    const row = rows.get(key) ?? { type: line.type, ratePpm: line.ratePpm, base: 0n, tax: 0n };
    rows.set(key, { ...row, base: row.base + line.baseCents, tax: row.tax + line.taxCents });
  }
  return [...rows.values()]
    .filter((r) => r.tax > 0n)
    .map((r) => ({ type: r.type, rate_ppm: toJsonCents(r.ratePpm), base_cents: toJsonCents(r.base), tax_cents: toJsonCents(r.tax) }));
}

export function buildQuoteBody(input: QuoteBodyInput): QuoteBody {
  const { priced } = input;
  if (priced.totalCents <= 0n) throw new DomainError("INVALID_AMOUNT", "A quote total must be positive");
  const d = input.delivery ?? null;
  if ((input.fulfillment === "DELIVERY") !== (d !== null) || (input.fulfillment === "DELIVERY") !== (input.deliveryQuoteId !== null)) {
    throw new DomainError("INVALID_AMOUNT", "Delivery quotes need a delivery quote and its fee parts; pickup quotes have neither");
  }
  const lines = priced.lines.map((p): QuoteBodyLine => {
    const src = input.lines.find((l) => l.lineId === p.lineId);
    if (!src) throw new DomainError("INVALID_AMOUNT", "Priced line has no source line", { line_id: p.lineId });
    return {
      line_id: src.lineId, item_key: src.itemKey, name: src.name, qty: src.qty,
      options: src.options.map((o) => ({ group_key: o.groupKey, option_key: o.optionKey, name: o.name, qty: o.qty, price_delta_cents: o.priceDeltaCents })),
      instructions: src.instructions, for_person: src.forPerson,
      unit_cents: toJsonCents(p.unitCents), subtotal_cents: toJsonCents(p.subtotalCents),
      discount_cents: toJsonCents(p.discountCents), tax_cents: toJsonCents(p.taxCents),
    };
  });
  return {
    v: 1,
    cart_id: input.cartId, cart_revision: input.cartRevision, store_id: input.storeId, menu_version_id: input.menuVersionId,
    fulfillment: input.fulfillment, fee_policy_id: input.feePolicyId, service_fee_payer: input.serviceFeePayer,
    delivery_quote_id: input.deliveryQuoteId, tax_rules_version: priced.taxRulesVersion,
    lines,
    subtotal_cents: toJsonCents(priced.subtotalCents), discount_cents: toJsonCents(priced.discountCents),
    service_fee_cents: toJsonCents(priced.serviceFeeCents), delivery_fee_cents: toJsonCents(priced.deliveryFeeCents),
    tax_cents: toJsonCents(priced.taxCents), tax_breakdown: aggregateTax(priced.taxBreakdown),
    tip_cents: toJsonCents(priced.tipCents), total_cents: toJsonCents(priced.totalCents),
    application_fee_cents: toJsonCents(priced.applicationFeeCents),
    currency: "CAD",
    expires_at: input.expiresAt.toISOString(),
    estimated_ready_at: input.estimatedReadyAt?.toISOString() ?? null,
    ...(d ? {
      delivery: {
        kind: d.kind, provider_fee_cents: toJsonCents(d.providerFeeCents), restaurant_subsidy_cents: toJsonCents(d.restaurantSubsidyCents),
        fee_range_cents: d.feeRangeCents ? [toJsonCents(d.feeRangeCents[0]), toJsonCents(d.feeRangeCents[1])] as const : null,
        ...(d.billedTo === "RESTAURANT" ? { billed_to: "RESTAURANT" as const } : {}),
      },
    } : {}),
    ...(priced.credit ? { credit_cents: toJsonCents(priced.credit.creditCents), credit_owed_cents: toJsonCents(priced.credit.owedCents) } : {}),
  };
}
