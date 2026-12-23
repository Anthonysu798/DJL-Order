// Per-line tax, rounded half-up per tax type (specs/03 §3.4). QST is computed on the same base as GST.
// TODO(product): tax Model A (04 §3.1: who is the supplier of the service and delivery fees) needs a Canadian CPA's
// sign-off before live payments. Rates and categories here follow the spec as written (DECISIONS-LOG 2026-12-20).
import { DomainError } from "../errors.ts";
import { type Cents, mulDivHalfUp, sumCents } from "../money/index.ts";
import { BLOCKED_CATEGORIES, ONTARIO_RELIEF, type Province, type TaxCategory, type TaxComponent, type TaxRules, type TaxType } from "./rules.ts";

export interface TaxLine {
  readonly type: TaxType;
  readonly ratePpm: bigint;
  readonly baseCents: Cents;
  readonly taxCents: Cents;
}

export interface TaxContext {
  readonly province: Province;
  readonly rules: TaxRules;
  /** True only when the order qualifies for Ontario's ≤ $4 food relief. */
  readonly ontarioFoodRelief?: boolean;
}

const FOOD_CATEGORIES: readonly TaxCategory[] = ["PREPARED_FOOD", "BEVERAGE"];

export function assertSellableCategory(category: string): asserts category is TaxCategory {
  if ((BLOCKED_CATEGORIES as readonly string[]).includes(category)) {
    throw new DomainError("CATEGORY_NOT_ALLOWED", `Category ${category} cannot be sold in v1`, { category });
  }
}

function componentsFor(category: TaxCategory, ctx: TaxContext): readonly TaxComponent[] {
  if (ctx.rules.untaxed.includes(category)) return [];
  const standard = ctx.rules.standard[ctx.province];
  if (!standard) throw new DomainError("UNSUPPORTED_PROVINCE", `No tax rules for ${ctx.province}`);
  if (ctx.ontarioFoodRelief && ctx.province === "ON" && FOOD_CATEGORIES.includes(category)) {
    return [{ type: "HST", ratePpm: ONTARIO_RELIEF.reducedRatePpm }];
  }
  return standard;
}

export function taxFor(amount: Cents, category: TaxCategory, ctx: TaxContext): TaxLine[] {
  return componentsFor(category, ctx).map((component) => ({
    type: component.type,
    ratePpm: component.ratePpm,
    baseCents: amount,
    taxCents: mulDivHalfUp(amount, component.ratePpm, 1_000_000n),
  }));
}

export function totalTax(lines: readonly TaxLine[]): Cents {
  return sumCents(lines.map((line) => line.taxCents));
}

/** Whether Ontario's ≤ $4 relief applies to a set of food/beverage line amounts. */
export function qualifiesForOntarioRelief(province: Province, foodAmounts: readonly Cents[]): boolean {
  return province === "ON" && foodAmounts.length > 0 && sumCents(foodAmounts) <= ONTARIO_RELIEF.thresholdCents;
}

export function isFoodCategory(category: TaxCategory): boolean {
  return FOOD_CATEGORIES.includes(category);
}
