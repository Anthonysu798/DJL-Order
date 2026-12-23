// Menu validation at publish (specs/02 §7, CAT-011..CAT-013). Errors block publish; warnings are shown to
// the owner, and PRICE_JUMP warnings need a second confirmation click (CAT-013).
import type { ItemTaxCategory, MenuCategory, MenuContent, MenuItem } from "./menu.ts";
import { IssueSink, checkDuplicates, type MenuIssue, type MenuValidation } from "./menuIssues.ts";
import { validateGroups } from "./validateGroups.ts";

/** §7: item price must be within $0…$1,000. */
export const ITEM_PRICE_MAX_CENTS = 100_000;
/** §7: names longer than this are truncated in agent cards. */
export const LONG_NAME_CHARS = 60;
/** §7: a price change above 30% against the previous version may be a typo. */
const PRICE_JUMP_NUM = 3n;
const PRICE_JUMP_DEN = 10n;

/** Not sold on DJL Order in v1 (§7, §9). */
const RESTRICTED: ReadonlySet<ItemTaxCategory> = new Set<ItemTaxCategory>(["ALCOHOL", "CANNABIS", "TOBACCO"]);

const isBlank = (s: string | null): boolean => s === null || s.trim().length === 0;

function checkCategories(sink: IssueSink, categories: readonly MenuCategory[]): void {
  checkDuplicates(sink, categories.map((c) => c.key), "category");
  for (const c of categories) {
    sink.screen("CATEGORY_NAME", c.name, c.key, "name");
    sink.screenTranslations("CATEGORY_NAME", c.nameI18n, c.key, "nameI18n");
  }
}

function checkItemPrice(sink: IssueSink, item: MenuItem): void {
  const price = item.priceCents;
  if (price === null) {
    sink.error("NO_PRICE", "Item has no price.", item.stableKey, "priceCents");
  } else if (!Number.isSafeInteger(price) || price < 0 || price > ITEM_PRICE_MAX_CENTS) {
    sink.error("PRICE_OUT_OF_RANGE", "Item price must be whole cents between 0 and 100000.", item.stableKey, "priceCents");
  }
  if (item.taxCategory === null) {
    sink.error("NO_TAX_CATEGORY", "Item has no tax category.", item.stableKey, "taxCategory");
  } else if (RESTRICTED.has(item.taxCategory)) {
    sink.error("RESTRICTED_ITEM", "Alcohol, cannabis and tobacco are not sold on DJL Order.", item.stableKey, "taxCategory");
  }
}

function checkItemRefs(sink: IssueSink, item: MenuItem, categoryKeys: ReadonlySet<string>, groupKeys: ReadonlySet<string>): void {
  if (!categoryKeys.has(item.categoryKey)) {
    sink.error("UNKNOWN_REFERENCE", "Item points to a category that is not in this version.", item.stableKey, "categoryKey");
  }
  for (const key of item.groupKeys) {
    if (!groupKeys.has(key)) {
      sink.error("UNKNOWN_REFERENCE", "Item points to a modifier group that is not in this version.", item.stableKey, `groupKeys[${key}]`);
    }
  }
}

function checkItemText(sink: IssueSink, item: MenuItem): void {
  sink.screen("ITEM_NAME", item.name, item.stableKey, "name");
  sink.screenTranslations("ITEM_NAME", item.nameI18n, item.stableKey, "nameI18n");
  if (item.description !== null && item.description.length > 0) {
    sink.screen("ITEM_DESCRIPTION", item.description, item.stableKey, "description");
  }
  if (Array.from(item.name.trim()).length > LONG_NAME_CHARS) {
    sink.warn("LONG_NAME", `Item name is longer than ${LONG_NAME_CHARS} characters and will be cut short in agent cards.`, item.stableKey, "name");
  }
  if (isBlank(item.imageUrl)) sink.warn("NO_IMAGE", "Item has no image.", item.stableKey, "imageUrl");
  if (isBlank(item.description)) sink.warn("NO_DESCRIPTION", "Item has no description.", item.stableKey, "description");
}

/** |new − old| / old > 30%, in integer arithmetic. A price set on a previously free item always counts. */
function isPriceJump(oldCents: number, newCents: number): boolean {
  const oldC = BigInt(oldCents);
  const diff = BigInt(newCents) - oldC;
  const absDiff = diff < 0n ? -diff : diff;
  if (oldC === 0n) return absDiff > 0n;
  return absDiff * PRICE_JUMP_DEN > oldC * PRICE_JUMP_NUM;
}

function checkPriceJumps(sink: IssueSink, items: readonly MenuItem[], previous: MenuContent | null): void {
  if (previous === null) return;
  const before = new Map<string, number>();
  for (const p of previous.items) if (p.priceCents !== null && Number.isSafeInteger(p.priceCents)) before.set(p.stableKey, p.priceCents);
  for (const item of items) {
    const old = before.get(item.stableKey);
    if (old === undefined || item.priceCents === null || !Number.isSafeInteger(item.priceCents)) continue;
    if (isPriceJump(old, item.priceCents)) {
      sink.warn("PRICE_JUMP", `Price changed by more than 30% since the last published version (${old} → ${item.priceCents} cents).`, item.stableKey, "priceCents");
    }
  }
}

function checkAllergenCoverage(sink: IssueSink, items: readonly MenuItem[]): void {
  const unknown = items.filter((i) => i.allergens === null).length;
  if (items.length > 0 && unknown * 2 > items.length) {
    sink.warn("ALLERGENS_MOSTLY_UNKNOWN", `Allergens are unknown for ${unknown} of ${items.length} items.`);
  }
}

/** Validate a draft before publish. `previous` is the currently published content (null for a first publish). */
export function validateMenu(content: MenuContent, previous: MenuContent | null): MenuValidation {
  const sink = new IssueSink();
  if (content.items.length === 0) sink.error("EMPTY_MENU", "The menu has no items.");
  checkCategories(sink, content.categories);
  validateGroups(sink, content.groups);

  checkDuplicates(sink, content.items.map((i) => i.stableKey), "item");
  const categoryKeys = new Set(content.categories.map((c) => c.key));
  const groupKeys = new Set(content.groups.map((g) => g.stableKey));
  for (const item of content.items) {
    checkItemPrice(sink, item);
    checkItemRefs(sink, item, categoryKeys, groupKeys);
    checkItemText(sink, item);
  }
  checkAllergenCoverage(sink, content.items);
  checkPriceJumps(sink, content.items, previous);
  return sink.result();
}

/** Stable keys whose price jumped (CAT-013): the owner must confirm these a second time before publish. */
export function priceJumpKeys(result: MenuValidation): string[] {
  const keys = result.warnings.flatMap((w: MenuIssue) => (w.code === "PRICE_JUMP" && w.stableKey !== undefined ? [w.stableKey] : []));
  return [...new Set(keys)];
}
