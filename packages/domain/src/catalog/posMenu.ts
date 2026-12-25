// A till's menu becomes ours (specs/02 §10.3, §11). The till decides names, prices and choices; what only the restaurant
// told us stays: allergens, translations, photos, spice, tax category, category hours the till says nothing about. Two rules protect people:
// an allergen answer is never guessed, and a dish that became another dish loses its "contains none" (S3).
// A synced menu goes live by itself only when nobody would want to look at it first (`goLiveHolds`).
import type { MenuCategory, MenuContent, MenuItem, MenuModifierGroup, MenuOption, NameTranslations } from "./menu.ts";
import type { MenuIssue, MenuValidation } from "./menuIssues.ts";

/** Keys a till's adapter makes look like "sq:ITEM:…"; keys made in our editor never contain a colon. */
export const isPosKey = (stableKey: string): boolean => /^[a-z]{2,4}:/.test(stableKey);

export interface PosMenuMerge {
  readonly content: MenuContent;
  /** Dishes the till has but we can't sell yet, by stable key. */
  readonly noTax: readonly string[];
  readonly noPrice: readonly string[];
  /** Dishes and choices whose allergen answer may no longer be right: their name or description changed. */
  readonly recheckAllergens: readonly string[];
}

interface MergeOptions {
  /** The owner just chose what their till's taxes mean: that answer wins over what the dish had. */
  readonly preferPosTax: boolean;
}

interface Named { readonly name: string; readonly nameI18n?: NameTranslations | undefined }
/** A translation of the old name would be a lie under the new one. */
const keptTranslations = (now: Named, before: Named | undefined): { readonly nameI18n: NameTranslations } => ({ nameI18n: before && before.name === now.name ? before.nameI18n ?? {} : {} });

/** The same food keeps its answer. A changed one keeps "contains …" (a person looks at it) but never "contains none". */
function keptAllergens<T>(before: readonly T[] | null, sameFood: boolean): readonly T[] | null {
  if (sameFood || before === null) return before;
  return before.length > 0 ? before : null;
}

function mergeOption(o: MenuOption, before: MenuOption | undefined, recheck: string[]): MenuOption {
  const same = before?.name === o.name;
  if (before && before.allergens !== null && !same) recheck.push(o.stableKey);
  return { ...o, ...keptTranslations(o, before), allergens: before ? keptAllergens(before.allergens, same) : null };
}

function mergeItem(i: MenuItem, before: MenuItem | undefined, options: MergeOptions, recheck: string[]): MenuItem {
  if (!before) return { ...i, allergens: null };
  const description = i.description ?? before.description;
  const same = before.name === i.name && before.description === description;
  if (before.allergens !== null && !same) recheck.push(i.stableKey);
  return {
    ...i, ...keptTranslations(i, before), description,
    allergens: keptAllergens(before.allergens, same),
    dietaryTags: same ? before.dietaryTags : i.dietaryTags,
    taxCategory: options.preferPosTax ? i.taxCategory ?? before.taxCategory : before.taxCategory ?? i.taxCategory,
    imageUrl: before.imageUrl ?? i.imageUrl, spiceLevel: before.spiceLevel, maxQtyPerOrder: before.maxQtyPerOrder,
  };
}

/** Drops categories and groups no dish uses, so nothing empty is stored or shown. */
export function withoutUnused(content: MenuContent): MenuContent {
  const categories = new Set(content.items.map((i) => i.categoryKey));
  const groups = new Set(content.items.flatMap((i) => i.groupKeys));
  return { items: content.items, categories: content.categories.filter((c) => categories.has(c.key)), groups: content.groups.filter((g) => groups.has(g.stableKey)) };
}

interface HandMade { readonly items: MenuItem[]; readonly groups: MenuModifierGroup[]; readonly categories: MenuCategory[] }

/** Dishes the owner added here, next to the till's. Only once the menu is the till's: before that, the old menu is replaced. */
function handMade(ours: MenuContent | null, categoryByName: ReadonlyMap<string, string>, itemCount: number, categoryCount: number): HandMade {
  if (!ours?.items.some((i) => isPosKey(i.stableKey))) return { items: [], groups: [], categories: [] };
  const own = ours.items.filter((i) => !isPosKey(i.stableKey));
  const used = new Set(own.flatMap((i) => i.groupKeys));
  const nameOf = new Map(ours.categories.map((c) => [c.key, c.name]));
  const home = (i: MenuItem) => categoryByName.get(nameOf.get(i.categoryKey) ?? "") ?? i.categoryKey;
  const items = own.map((i, n) => ({ ...i, categoryKey: home(i), sort: itemCount + n }));
  const needed = new Set(items.map((i) => i.categoryKey));
  return {
    items, groups: ours.groups.filter((g) => used.has(g.stableKey) && !isPosKey(g.stableKey)),
    categories: ours.categories.filter((c) => needed.has(c.key) && !categoryByName.has(c.name)).map((c, n) => ({ ...c, sort: categoryCount + n })),
  };
}

/** `ours`: the draft being worked on, else the live menu. Names must already be cleaned the way we store them. */
export function mergePosMenu(pos: MenuContent, ours: MenuContent | null, options: MergeOptions): PosMenuMerge {
  const recheck: string[] = [];
  const items = new Map(ours?.items.map((i) => [i.stableKey, i]));
  const choices = new Map(ours?.groups.flatMap((g) => g.options.map((o) => [o.stableKey, o] as const)));
  const groups = new Map(ours?.groups.map((g) => [g.stableKey, g]));
  const categories = new Map(ours?.categories.map((c) => [c.name, c]));
  const merged = pos.items.map((i) => mergeItem(i, items.get(i.stableKey), options, recheck));
  const sellable = merged.filter((i) => i.priceCents !== null && i.taxCategory !== null);
  const own = handMade(ours, new Map(pos.categories.map((c) => [c.name, c.key])), pos.items.length, pos.categories.length);
  const content = withoutUnused({
    items: [...sellable, ...own.items],
    categories: [...pos.categories.map((c) => ({ ...c, ...keptTranslations(c, categories.get(c.name)), availableWindows: c.availableWindows ?? categories.get(c.name)?.availableWindows ?? null })), ...own.categories],
    groups: [...pos.groups.map((g) => ({ ...g, ...keptTranslations(g, groups.get(g.stableKey)), options: g.options.map((o) => mergeOption(o, choices.get(o.stableKey), recheck)) })), ...own.groups],
  });
  return {
    content, recheckAllergens: [...new Set(recheck)],
    noPrice: merged.filter((i) => i.priceCents === null).map((i) => i.stableKey),
    noTax: merged.filter((i) => i.priceCents !== null && i.taxCategory === null).map((i) => i.stableKey),
  };
}

export type GoLiveHold = "FIRST_MENU" | "ERRORS" | "NEW_WARNINGS" | "MANY_GONE" | "CHOICE_PRICE" | "PRICE_DROP" | "ALLERGENS";

const issueKey = (w: MenuIssue) => `${w.code}|${w.stableKey ?? ""}|${w.field ?? ""}`;
const MIN_CHOICE_CHANGE_CENTS = 100;

/** Publish rules only look at dish prices (CAT-013); a till can also move a size or topping from $1 to $100. */
function choicePriceJumped(live: MenuContent, next: MenuContent): boolean {
  const before = new Map(live.groups.flatMap((g) => g.options.map((o) => [o.stableKey, o.priceDeltaCents] as const)));
  return next.groups.some((g) => g.options.some((o) => {
    const old = before.get(o.stableKey);
    if (old === undefined) return false;
    const change = Math.abs(o.priceDeltaCents - old);
    return change >= MIN_CHOICE_CHANGE_CENTS && change * 10 > Math.abs(old) * 3;
  }));
}

/** What a dish costs at the least: its price and the cheapest answers to the choices it can't be ordered without. At many tills
 *  the dish itself is $0 and the size carries the price. */
function lowestPrice(item: MenuItem, groups: ReadonlyMap<string, MenuModifierGroup>): number | null {
  if (item.priceCents === null) return null;
  return item.groupKeys.reduce((sum, key) => {
    const g = groups.get(key);
    if (!g || g.minSelect === 0) return sum;
    return sum + g.options.map((o) => o.priceDeltaCents).sort((a, b) => a - b).slice(0, g.minSelect).reduce((a, b) => a + b, 0);
  }, item.priceCents);
}

/** 20% or more less, all together. */
const fellTogether = (was: number, is: number): boolean => was > 0 && is * 5 <= was * 4;

/** Each step may be small: what counts is how far prices are from the menu a person last put live (RT-210). One dish more than
 *  30% under its price there, or all dishes or all choices together 20% or more: a till taken over, or a slip that sells
 *  everything too cheap. */
function pricesFell(approved: MenuContent, next: MenuContent): boolean {
  const groupsOf = (m: MenuContent) => new Map(m.groups.map((g) => [g.stableKey, g]));
  const [oldGroups, newGroups] = [groupsOf(approved), groupsOf(next)];
  const before = new Map(approved.items.map((i) => [i.stableKey, lowestPrice(i, oldGroups)]));
  const [dishes, choices] = [{ was: 0, is: 0 }, { was: 0, is: 0 }];
  for (const i of next.items) {
    const [old, now] = [before.get(i.stableKey), lowestPrice(i, newGroups)];
    if (typeof old !== "number" || now === null) continue;
    if (now * 10 < old * 7) return true;
    dishes.was += old;
    dishes.is += now;
  }
  const deltas = new Map(approved.groups.flatMap((g) => g.options.map((o) => [o.stableKey, o.priceDeltaCents] as const)));
  for (const o of next.groups.flatMap((g) => g.options)) {
    const old = deltas.get(o.stableKey);
    if (old === undefined || old <= 0) continue;
    choices.was += old;
    choices.is += o.priceDeltaCents;
  }
  return fellTogether(dishes.was, dishes.is) || (choices.was - choices.is >= MIN_CHOICE_CHANGE_CENTS && fellTogether(choices.was, choices.is));
}

/** Why a person must look before this menu goes live; empty = it may publish itself. `checked` was validated against `live`;
 *  `approved` is the menu a person last put live. */
export function goLiveHolds(live: MenuContent | null, liveCheck: MenuValidation | null, next: MenuContent, checked: MenuValidation, recheckAllergens: number, approved: MenuContent | null = live): GoLiveHold[] {
  const holds: GoLiveHold[] = [];
  if (checked.errors.length > 0) holds.push("ERRORS");
  if (!live?.items.some((i) => isPosKey(i.stableKey))) return [...holds, "FIRST_MENU"];
  const known = new Set((liveCheck?.warnings ?? []).map(issueKey));
  if (checked.warnings.some((w) => !known.has(issueKey(w)))) holds.push("NEW_WARNINGS");
  const keys = new Set(next.items.map((i) => i.stableKey));
  if (live.items.filter((i) => !keys.has(i.stableKey)).length * 2 > live.items.length) holds.push("MANY_GONE");
  if (choicePriceJumped(live, next) || (approved && choicePriceJumped(approved, next))) holds.push("CHOICE_PRICE");
  if (approved && pricesFell(approved, next)) holds.push("PRICE_DROP");
  if (recheckAllergens > 0) holds.push("ALLERGENS");
  return holds;
}
