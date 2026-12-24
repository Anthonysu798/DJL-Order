// Public surface of the catalog module: merchant-text safety (specs/02 §8) and publish validation (§7).
export { screenMerchantText, MAX_LENGTH, MAX_RAW_LENGTH } from "./screenMerchantText.ts";
export type { MerchantTextField, ScreenResult, ScreenStatus, CleanupKind } from "./screenMerchantText.ts";
export { hasContactDetails, isPersonName } from "./personName.ts";
export { INJECTION_PATTERNS_VERSION } from "./injectionPatterns.ts";
export { ALLERGENS, DIETARY_TAGS, MENU_LOCALES } from "./menu.ts";
export type { Allergen, DietaryTag, ItemTaxCategory, MenuCategory, MenuContent, MenuItem, MenuLocale, MenuModifierGroup, MenuOption, NameTranslations, ServiceWindow } from "./menu.ts";
export { validateMenu, priceJumpKeys, ITEM_PRICE_MAX_CENTS, LONG_NAME_CHARS } from "./validate.ts";
export { OPTION_DELTA_MIN_CENTS, OPTION_DELTA_MAX_CENTS, MAX_GROUP_DEPTH } from "./validateGroups.ts";
export type { MenuIssue, MenuIssueCode, MenuErrorCode, MenuWarningCode, MenuValidation } from "./menuIssues.ts";
export { applyMenuOps } from "./menuOps.ts";
export type { MenuOp, CategoryInput, ItemInput } from "./menuOps.ts";
export { menuCanonical, countMenuChanges } from "./menuCanonical.ts";
export { goLiveHolds, isPosKey, mergePosMenu, withoutUnused, type GoLiveHold, type PosMenuMerge } from "./posMenu.ts";
export { requiredChoiceSoldOut } from "./soldOut.ts";
export { cleanUnicode } from "./unicode.ts";
export { CSV_PROBLEMS, MENU_CSV_COLUMNS, MENU_CSV_MAX_ROWS, csvMenuOps, readMenuCsv } from "./csv/index.ts";
export type { CsvItem, CsvKeys, CsvPlan, CsvProblem, CsvRowError, MenuCsvColumn, MenuCsvFileProblem, MenuCsvResult } from "./csv/index.ts";
