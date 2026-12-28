// Public surface of @maple/domain. Pure functions only (docs/CODEBASE.md §3).
export { DomainError, type DomainErrorCode } from "./errors.ts";
export { cents, sumCents, toJsonCents, type Cents } from "./money/index.ts";
export { taxRulesAt, taxRulesOf, type TaxRulePeriod, CA_2026_12_1, ON_MIN_ORDER_CENTS, minimumOrderCents, assertSellableCategory, taxFor } from "./tax/index.ts";
export type { Province, TaxRules, MenuTaxCategory, TaxLine } from "./tax/index.ts";
export { cleanAddressText, normalizePostalCode, postalFsa, postalMatchesProvince } from "./address/index.ts";
export {
  absorbDrift, customerDeliveryFee, estimateRange, MAX_ABSORBED_DRIFT_CENTS, zoneRange, type DeliveryFee, type DeliveryFeeInput, type PriceBand,
} from "./pricing/index.ts";
export {
  applyCredit, borneByRestaurant, cashForDishes, cashShare, creditBack, CREDIT_MIN_FOOD_CENTS, CREDIT_PER_ORDER_MAX_CENTS, creditThatFits, feeBeforeCredit, MIN_CHARGE_CENTS, repayFromFee, returnFee,
  splitCredit, usableCredit, type CreditSplit, type FeeReturn,
} from "./pricing/index.ts";
export { allocateRefund, feeTaxes, priceCart, receiptLine, repriceAfterRemovals, type ChargedParts, type RepriceInput, type RepriceResult } from "./pricing/index.ts";
export {
  lineValue, MANAGER_REFUND_LIMIT_CENTS, mayApproveRefund, refundableQuantity, refundFeeShare, SECOND_PERSON_ABOVE_CENTS, staffRefundLimit, valueOfPicks,
  type FeeShare, type LinePick, type LinesValue, type RefundableLine, type RefundResponsibility, type StaffRole,
} from "./pricing/index.ts";
export type { PriceCartInput, PricedCredit, PricedQuote, PricedLine, PricedLineInput, FeePolicy, FeePayer, CourierBilledTo, DeliveryMode, Fulfillment, TipInput } from "./pricing/index.ts";
export { assertFeeNotice, FEE_NOTICE_MS, feeChangeNeedsNotice, type FeeTerms } from "./pricing/index.ts";
export * from "./state/index.ts";
export { fixedClock, HOUR_MS, MINUTE_MS, type Clock, type TestClock } from "./clock/index.ts";
export { hasContactDetails, isPersonName, screenMerchantText, INJECTION_PATTERNS_VERSION, ALLERGENS, DIETARY_TAGS, MENU_LOCALES, type MerchantTextField, type ScreenResult } from "./catalog/index.ts";
export type { Allergen, DietaryTag, ItemTaxCategory, MenuCategory, MenuContent, MenuItem, MenuLocale, MenuModifierGroup, MenuOption, NameTranslations, ServiceWindow } from "./catalog/index.ts";
export { validateMenu, priceJumpKeys, applyMenuOps, menuCanonical, countMenuChanges, requiredChoiceSoldOut } from "./catalog/index.ts";
export { goLiveHolds, isPosKey, mergePosMenu, withoutUnused, type GoLiveHold, type PosMenuMerge } from "./catalog/index.ts";
export { CSV_PROBLEMS, MENU_CSV_COLUMNS, MENU_CSV_MAX_ROWS, csvMenuOps, readMenuCsv } from "./catalog/index.ts";
export type { CsvItem, CsvKeys, CsvPlan, CsvProblem, CsvRowError, MenuCsvColumn, MenuCsvFileProblem, MenuCsvResult } from "./catalog/index.ts";
export type { MenuOp, CategoryInput, ItemInput } from "./catalog/index.ts";
export type { MenuIssue, MenuIssueCode, MenuErrorCode, MenuWarningCode, MenuValidation } from "./catalog/index.ts";
export { isOpenAt, closingTimeAfter, nextOpening, asapCutoff, isWithinWindows, endOfServiceDay, addDays, localParts, wallToInstant, storeZone } from "./hours/index.ts";
export type { AsapCutoffInput, AsapCutoffResult, HoursOverride, HoursService, LocalParts, ServiceKind, StoreSchedule, WeeklyHoursRow } from "./hours/index.ts";
export { canonicalJson } from "./canonical/index.ts";
export * from "./search/index.ts";
export * from "./cart/index.ts";
export * from "./group/index.ts";
export * from "./growth/index.ts";
export * from "./quote/index.ts";
export * from "./lateness/index.ts";
export * from "./savedPayment/index.ts";
