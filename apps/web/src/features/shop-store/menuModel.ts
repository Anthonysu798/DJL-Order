// The published menu, indexed for the page: groups by key, categories filtered by what the customer types.
import type { PublicCategory, PublicGroup, PublicItem, PublicMenuResponse } from "@maple/contracts";
import type { ChoiceItem } from "@maple/contracts/choices";
import type { Locale } from "@maple/i18n";

export type Groups = ReadonlyMap<string, PublicGroup>;

export const groupsOf = (menu: PublicMenuResponse): Groups => new Map(menu.groups.map((g) => [g.stable_key, g]));
export const choiceItem = (item: PublicItem): ChoiceItem => ({ priceCents: item.price_cents, groupKeys: item.group_keys });

/** What to call something in the customer's language, and the restaurant's own name when that differs: the cart, the
 *  receipt and the kitchen use the restaurant's name, so it stays in sight. */
export function shownName(entry: Pick<PublicItem, "name" | "name_i18n">, locale: Locale): { readonly name: string; readonly original: string | null } {
  const translated = entry.name_i18n?.[locale];
  return translated && translated !== entry.name ? { name: translated, original: entry.name } : { name: entry.name, original: null };
}

const allNames = (i: PublicItem) => [i.name, ...Object.values(i.name_i18n ?? {})].join(" ");

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function filterCategories(categories: readonly PublicCategory[], query: string): readonly PublicCategory[] {
  const q = fold(query.trim());
  const shown = q ? categories.map((c) => ({ ...c, items: c.items.filter((i) => fold(`${allNames(i)} ${i.description_short ?? i.description ?? ""}`).includes(q)) })) : categories;
  return shown.filter((c) => c.items.length > 0);
}

/** True when a required choice can only make the item dearer, so the listed price is where it starts. */
export function startsFrom(item: PublicItem, groups: Groups): boolean {
  return item.group_keys.some((k) => {
    const g = groups.get(k);
    if (!g || g.min_select === 0) return false;
    const prices = g.options.filter((o) => o.available).map((o) => o.price_delta_cents);
    return prices.length > 0 && Math.max(...prices) > 0;
  });
}

export const canOrder = (menu: PublicMenuResponse) => menu.store.ordering === "OPEN";
