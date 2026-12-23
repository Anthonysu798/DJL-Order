// Canonical, id-free form of a menu (specs/02 §2 content_hash, CAT-014). Core hashes canonicalJson of this with
// SHA-256; the same menu must give the same bytes whatever row ids, sort numbers or array order it was stored with.
import { canonicalJson } from "../canonical/index.ts";
import type { MenuCategory, MenuContent, MenuItem, MenuModifierGroup, MenuOption, NameTranslations } from "./menu.ts";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const sortedStrings = (xs: readonly string[] | null): string[] | null => (xs === null ? null : [...xs].sort());

/** Order by `sort`, then by a stable tie-breaker; positions replace sort numbers (0,1,2 and 10,20,30 hash the same). */
function ordered<T>(xs: readonly T[], sortOf: (x: T) => number, tie: (x: T) => string): T[] {
  return [...xs].sort((a, b) => sortOf(a) - sortOf(b) || (tie(a) < tie(b) ? -1 : tie(a) > tie(b) ? 1 : 0));
}

/** Left out when there are none, so menus without translations keep the hash they always had. */
function translations(n: { readonly nameI18n?: NameTranslations | undefined }): { [key: string]: Json } {
  const entries = Object.entries(n.nameI18n ?? {});
  return entries.length === 0 ? {} : { name_i18n: Object.fromEntries(entries) };
}

function canonicalOption(o: MenuOption): Json {
  return {
    stable_key: o.stableKey, name: o.name, price_delta_cents: o.priceDeltaCents, is_default: o.isDefault,
    allergens: sortedStrings(o.allergens), nested_group_key: o.nestedGroupKey, ...translations(o),
  };
}

function canonicalGroup(g: MenuModifierGroup): Json {
  return {
    stable_key: g.stableKey, name: g.name, min_select: g.minSelect, max_select: g.maxSelect, max_qty_per_option: g.maxQtyPerOption,
    options: ordered(g.options, (o) => o.sort, (o) => o.stableKey).map(canonicalOption), ...translations(g),
  };
}

/** Item without its category key (categories have no stable key across versions) and without its sort number. */
function canonicalItem(i: MenuItem): Json {
  return {
    stable_key: i.stableKey, name: i.name, description: i.description, price_cents: i.priceCents, tax_category: i.taxCategory,
    image_url: i.imageUrl, dietary_tags: [...i.dietaryTags].sort(), allergens: sortedStrings(i.allergens),
    spice_level: i.spiceLevel, max_qty_per_order: i.maxQtyPerOrder, group_keys: [...i.groupKeys], // attach order is display order
    ...translations(i),
  };
}

function itemsIn(items: readonly MenuItem[]): Json[] {
  return ordered(items, (i) => i.sort, (i) => i.stableKey).map(canonicalItem);
}

function canonicalCategory(c: MenuCategory, items: readonly MenuItem[]): Json {
  const windows = c.availableWindows?.map((w) => ({ days: [...w.days].sort((a, b) => a - b), from: w.from, to: w.to })) ?? null;
  return { name: c.name, ...translations(c), available_windows: windows, items: itemsIn(items.filter((i) => i.categoryKey === c.key)) };
}

/**
 * Categories nest their items and are identified by position and content, not by key: category keys are row ids
 * that change every version. Items whose category is missing are kept apart so they still count.
 */
export function menuCanonical(content: MenuContent): Json {
  const cats = content.categories.map((c) => ({ c, json: canonicalCategory(c, content.items) }));
  const categories = ordered(cats, (x) => x.c.sort, (x) => canonicalJson(x.json)).map((x) => x.json);
  const keys = new Set(content.categories.map((c) => c.key));
  return {
    categories,
    orphan_items: itemsIn(content.items.filter((i) => !keys.has(i.categoryKey))),
    groups: ordered(content.groups, () => 0, (g) => g.stableKey).map(canonicalGroup),
  };
}

function diffCount(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): number {
  let n = 0;
  for (const [key, json] of after) if (before.get(key) !== json) n += 1;
  for (const key of before.keys()) if (!after.has(key)) n += 1;
  return n;
}

function itemSignatures(content: MenuContent): Map<string, string> {
  const position = new Map<string, string>();
  for (const c of content.categories) position.set(c.key, c.name);
  return new Map(content.items.map((i) => [i.stableKey, canonicalJson([position.get(i.categoryKey) ?? null, i.sort, canonicalItem(i)])]));
}

/**
 * "You have unpublished changes (n)" (specs/08 §6): items and groups added, removed or changed by stable key, plus
 * categories whose name, windows or position differ. A count for people, not an exact diff.
 */
export function countMenuChanges(base: MenuContent | null, draft: MenuContent): number {
  const empty: MenuContent = { categories: [], items: [], groups: [] };
  const before = base ?? empty;
  const groups = (m: MenuContent) => new Map(m.groups.map((g) => [g.stableKey, canonicalJson(canonicalGroup(g))]));
  const cats = (m: MenuContent) => {
    const list = ordered(m.categories, (c) => c.sort, (c) => c.name);
    return new Map(list.map((c, i) => [`${i}`, canonicalJson([c.name, c.availableWindows, translations(c)])]));
  };
  return diffCount(itemSignatures(before), itemSignatures(draft)) + diffCount(groups(before), groups(draft)) + diffCount(cats(before), cats(draft));
}
