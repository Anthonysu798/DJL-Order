// Canadian sales-tax rule set (specs/03 §3.1). Versioned data; change only by PR with CPA review.
// Rates are parts per million so QST 9.975% stays an integer.
import { DomainError } from "../errors.ts";

export type Province = "ON" | "QC" | "BC" | "AB" | "SK" | "MB" | "NS" | "NB" | "NL" | "PE" | "YT" | "NT" | "NU";
export type TaxType = "GST" | "HST" | "QST" | "PST";
export type MenuTaxCategory = "PREPARED_FOOD" | "BEVERAGE" | "ZERO_RATED_GROCERY" | "EXEMPT";
export type FeeTaxCategory = "SERVICE_FEE" | "DELIVERY";
export type TaxCategory = MenuTaxCategory | FeeTaxCategory;
export const BLOCKED_CATEGORIES = ["ALCOHOL", "CANNABIS", "TOBACCO"] as const;

export interface TaxComponent {
  readonly type: TaxType;
  readonly ratePpm: bigint;
}

export interface TaxRules {
  readonly version: string;
  readonly standard: Readonly<Record<Province, readonly TaxComponent[]>>;
  /** Categories that carry no tax regardless of province. */
  readonly untaxed: readonly TaxCategory[];
}

const GST: TaxComponent = { type: "GST", ratePpm: 50_000n };
const hst = (ratePpm: bigint): TaxComponent => ({ type: "HST", ratePpm });

// PST on restaurant meals in BC, SK, MB is marked "verify" in specs/03; GST only until a CPA confirms.
export const CA_2026_12_1: TaxRules = {
  version: "CA-2026.12.1",
  standard: {
    ON: [hst(130_000n)],
    QC: [GST, { type: "QST", ratePpm: 99_750n }],
    BC: [GST],
    AB: [GST],
    SK: [GST],
    MB: [GST],
    NS: [hst(140_000n)],
    NB: [hst(150_000n)],
    NL: [hst(150_000n)],
    PE: [hst(150_000n)],
    YT: [GST],
    NT: [GST],
    NU: [GST],
  },
  untaxed: ["ZERO_RATED_GROCERY", "EXEMPT"],
};

export interface TaxRulePeriod { readonly from: Date; readonly rules: TaxRules }

/** EC-041: every rule set with the instant it starts to apply (midnight in the province that changes it). Newest last;
 *  a new rate is a new entry, never an edit: orders keep the rules they were quoted with. */
export const TAX_RULE_PERIODS: readonly TaxRulePeriod[] = [{ from: new Date(0), rules: CA_2026_12_1 }];

/** The rules in force at this instant: used once, when a quote is made. */
export function taxRulesAt(at: Date, periods: readonly TaxRulePeriod[] = TAX_RULE_PERIODS): TaxRules {
  const current = periods.filter((p) => p.from <= at).at(-1);
  if (!current) throw new DomainError("TAX_RULES_MISSING", "No tax rules apply at this time", { at: at.toISOString() });
  return current.rules;
}

/** The rules an existing quote was priced with. */
export function taxRulesOf(version: string, periods: readonly TaxRulePeriod[] = TAX_RULE_PERIODS): TaxRules {
  const found = periods.find((p) => p.rules.version === version);
  if (!found) throw new DomainError("TAX_RULES_MISSING", "The quote's tax rules are unknown", { version });
  return found.rules;
}

/** Ontario point-of-sale relief: food + drinks totalling ≤ $4.00 pay only the 5% federal part (specs/03 §3.3). */
export const ONTARIO_RELIEF = { thresholdCents: 400n, reducedRatePpm: 50_000n } as const;
/** Until a CPA confirms the relief's interaction with fees, ON stores require at least $4.01. */
export const ON_MIN_ORDER_CENTS = 401n;
/** EC-045: the smallest food total a store may take: its own minimum, and never less than its province allows. */
export const minimumOrderCents = (province: string, storeMinCents: bigint): bigint =>
  province === "ON" && storeMinCents < ON_MIN_ORDER_CENTS ? ON_MIN_ORDER_CENTS : storeMinCents;
