// The published menu, indexed for the page: groups by key, categories filtered by what the customer types or ticks.
// Everything here reads what the menu says; nothing is worked out about prices.
import type { PublicCategory, PublicGroup, PublicItem, PublicMenuResponse } from "@maple/contracts";
import type { ChoiceItem } from "@maple/contracts/choices";
import type { Locale } from "@maple/i18n";
import type { AddLine } from "../shop-cart/index.ts";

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

/** A vegan dish is a vegetarian one, so the "Vegetarian" filter keeps both. Only what the restaurant tagged counts. */
export const isVegetarian = (item: PublicItem): boolean => item.dietary_tags.some((d) => d === "VEGETARIAN" || d === "VEGAN");
export const hasVegetarian = (categories: readonly PublicCategory[]): boolean => categories.some((c) => c.items.some(isVegetarian));

export function filterCategories(categories: readonly PublicCategory[], query: string, vegetarian = false): readonly PublicCategory[] {
  const q = fold(query.trim());
  const keep = (i: PublicItem) => (!vegetarian || isVegetarian(i)) && (!q || fold(`${allNames(i)} ${i.description_short ?? i.description ?? ""}`).includes(q));
  const shown = q || vegetarian ? categories.map((c) => ({ ...c, items: c.items.filter(keep) })) : categories;
  return shown.filter((c) => c.items.length > 0);
}

export function findItem(categories: readonly PublicCategory[], key: string): PublicItem | null {
  for (const c of categories) { const found = c.items.find((i) => i.stable_key === key); if (found) return found; }
  return null;
}

/** A dish with nothing to choose goes into the order from the menu itself; one with choices opens its sheet first. */
export const addsAtOnce = (item: PublicItem): boolean => item.group_keys.length === 0;
export const plainLine = (item: PublicItem): AddLine => ({ op: "add", item_key: item.stable_key, quantity: 1, options: [] });

/** Two letters for a restaurant with no logo: the first of its first two words (one word gives one letter). */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return words.map((w) => [...w][0] ?? "").join("").toLocaleUpperCase();
}

export type Ways = "both" | "pickup" | "delivery";
export function waysOf(store: Pick<PublicMenuResponse["store"], "accepts_pickup" | "accepts_delivery">): Ways | null {
  if (store.accepts_pickup) return store.accepts_delivery ? "both" : "pickup";
  return store.accepts_delivery ? "delivery" : null;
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
