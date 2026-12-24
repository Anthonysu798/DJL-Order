// Inputs and outputs of the pricing engine (specs/03 §2, specs/04 §3).
import type { Cents } from "../money/index.ts";
import type { TaxLine } from "../tax/index.ts";
import type { MenuTaxCategory, Province, TaxRules } from "../tax/index.ts";

export interface OptionSelection {
  readonly priceDeltaCents: Cents;
  readonly qty: number;
}

export interface PricedLineInput {
  readonly lineId: string;
  readonly unitPriceCents: Cents;
  readonly qty: number;
  readonly taxCategory: MenuTaxCategory;
  readonly options: readonly OptionSelection[];
}

export type FeePayer = "CUSTOMER" | "MERCHANT";
export type Fulfillment = "PICKUP" | "DELIVERY";
export type DeliveryMode = "PLATFORM_COURIER_API" | "MERCHANT_DRIVERS";
/** Whose account the courier company bills (M11 §4.6). Fixed when the order is priced; absent = DJL Order's. */
export type CourierBilledTo = "PLATFORM" | "RESTAURANT";

export interface FeePolicy {
  readonly payer: FeePayer;
  readonly amountCents: Cents;
}

export interface TipInput {
  /** Whole percent of the pre-tax food amount, e.g. 15. */
  readonly percent?: number;
  readonly amountCents?: Cents;
}

export interface PriceCartInput {
  readonly lines: readonly PricedLineInput[];
  readonly feePolicy: FeePolicy;
  readonly taxRules: TaxRules;
  readonly province: Province;
  readonly fulfillment: Fulfillment;
  readonly delivery?: { readonly customerFeeCents: Cents; readonly mode: DeliveryMode; readonly restaurantSubsidyCents?: Cents; readonly billedTo?: CourierBilledTo };
  readonly tip?: TipInput;
  readonly discountCents?: Cents;
}

export interface PricedLine {
  readonly lineId: string;
  readonly unitCents: Cents;
  readonly qty: number;
  readonly subtotalCents: Cents;
  readonly discountCents: Cents;
  readonly taxCents: Cents;
}

export interface PricedCredit {
  readonly creditCents: Cents;
  /** What our fee could not cover; owed to the restaurant once the card is charged. */
  readonly owedCents: Cents;
}

export interface PricedQuote {
  readonly lines: readonly PricedLine[];
  readonly subtotalCents: Cents;
  readonly discountCents: Cents;
  readonly foodTaxCents: Cents;
  readonly serviceFeeCents: Cents;
  readonly serviceFeeTaxCents: Cents;
  readonly deliveryFeeCents: Cents;
  readonly deliveryTaxCents: Cents;
  readonly tipCents: Cents;
  readonly taxCents: Cents;
  /** What the card pays: with a credit, less than the lines above add up to. */
  readonly totalCents: Cents;
  readonly applicationFeeCents: Cents;
  /** Only when DJL Order pays part of this order (applyCredit). */
  readonly credit?: PricedCredit;
  readonly taxBreakdown: readonly TaxLine[];
  readonly taxRulesVersion: string;
}
