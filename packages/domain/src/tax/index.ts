// Public surface of the tax module.
export { taxRulesAt, taxRulesOf, TAX_RULE_PERIODS, type TaxRulePeriod, CA_2026_12_1, ON_MIN_ORDER_CENTS, minimumOrderCents, ONTARIO_RELIEF, BLOCKED_CATEGORIES } from "./rules.ts";
export type { Province, TaxType, MenuTaxCategory, FeeTaxCategory, TaxCategory, TaxComponent, TaxRules } from "./rules.ts";
export { assertSellableCategory, isFoodCategory, qualifiesForOntarioRelief, taxFor, totalTax } from "./calculate.ts";
export type { TaxContext, TaxLine } from "./calculate.ts";
