// What the home feed works out from what the server said. Nothing here invents a figure: a row is a selection of the
// restaurants the search returned, a cuisine tile is a tag one of them carries, and "order again" is the person's own
// past orders. The search has no cuisine filter, so a food type is sent as the search words (06 §5.1: the index covers
// names, cuisines and top dishes, and knows "noodles" finds pho).
import type { AccountOrders, SearchResult } from "@maple/contracts";

/** The strip at the top: the label key (feed.cat.*), the picture in /shop/categories and the words searched for. */
export const CATEGORIES = [
  { key: "pizza", image: "pizza", query: "pizza" }, { key: "burgers", image: "burger", query: "burger" }, { key: "sushi", image: "sushi", query: "sushi" },
  { key: "bubbleTea", image: "bubble-tea", query: "bubble tea" }, { key: "pho", image: "pho", query: "pho" }, { key: "dumplings", image: "dumplings", query: "dumplings" },
  { key: "ramen", image: "ramen", query: "ramen" }, { key: "chicken", image: "fried-chicken", query: "fried chicken" }, { key: "tacos", image: "tacos", query: "tacos" },
  { key: "curry", image: "curry", query: "curry" }, { key: "salads", image: "salad", query: "salad" }, { key: "noodles", image: "noodles", query: "noodles" },
  { key: "fries", image: "fries", query: "fries" }, { key: "sandwiches", image: "sandwich", query: "sandwich" }, { key: "bbq", image: "bbq", query: "bbq" },
  { key: "dessert", image: "dessert", query: "dessert" }, { key: "coffee", image: "coffee", query: "coffee" }, { key: "breakfast", image: "breakfast", query: "breakfast" },
] as const;
export type CategoryKey = (typeof CATEGORIES)[number]["key"];

export const categoryImage = (file: string): string => `/shop/categories/${file}.png`;

/** What the person narrowed the feed to: a food type from the strip, or a cuisine one of the restaurants carries. */
export type FeedPick = { readonly kind: "category"; readonly key: CategoryKey } | { readonly kind: "cuisine"; readonly tag: string };

export function pickQuery(pick: FeedPick | null): string {
  if (!pick) return "";
  if (pick.kind === "cuisine") return pick.tag.replaceAll("_", " ").trim().slice(0, 80);
  return CATEGORIES.find((c) => c.key === pick.key)?.query ?? "";
}

/** The filter chips the search can really apply: a price ceiling and three dietary tags. */
export const DIET_CHIPS = ["VEGETARIAN", "HALAL", "GLUTEN_FREE_INGREDIENTS"] as const;
export type DietChip = (typeof DIET_CHIPS)[number];
export interface FeedChips { readonly cheap: boolean; readonly diets: readonly DietChip[] }
export const NO_CHIPS: FeedChips = { cheap: false, diets: [] };
/** "$ and $$": price levels 1 and 2 of 4. */
export const CHEAP_LEVEL = 2;
export const chipsOn = (chips: FeedChips): boolean => chips.cheap || chips.diets.length > 0;
export function toggleDiet(chips: FeedChips, diet: DietChip): FeedChips {
  return { ...chips, diets: chips.diets.includes(diet) ? chips.diets.filter((d) => d !== diet) : DIET_CHIPS.filter((d) => d === diet || chips.diets.includes(d)) };
}

/** The cuisines of the restaurants on the page, in the order they first appear. Tags are a restaurant's own data: only
 * plain lower-case words are taken, so nothing odd is sent back as a search. */
export function cuisinesOf(results: readonly Pick<SearchResult, "cuisines">[], most = 8): readonly string[] {
  const seen = new Set<string>();
  for (const r of results) for (const tag of r.cuisines) if (/^[a-z][a-z_]{1,39}$/.test(tag)) seen.add(tag);
  return [...seen].slice(0, most);
}

/** Pickup this soon earns a place in the first row. The minutes are each restaurant's own, from the search. */
export const QUICK_MINUTES = 15;
type QuickFacts = Pick<SearchResult, "open_now" | "pickup">;
export function quickPickups<S extends QuickFacts>(results: readonly S[]): readonly S[] {
  return results.filter((r) => r.open_now && r.pickup.available && r.pickup.ready_in_min !== undefined && r.pickup.ready_in_min <= QUICK_MINUTES);
}
/** The row is worth showing when it is a real selection: at least two restaurants, and not simply every one below it. */
export const quickRowShown = (quick: number, all: number): boolean => quick >= 2 && quick < all;

export type PastOrder = AccountOrders["orders"][number];
/** The newest order from each restaurant, in the server's order (newest first). An order whose restaurant is gone
 * cannot be ordered again. */
export function recentStores(orders: readonly PastOrder[], most = 6): readonly PastOrder[] {
  const seen = new Set<string>();
  const kept: PastOrder[] = [];
  for (const o of orders) {
    if (o.store_slug === "unknown" || seen.has(o.store_slug)) continue;
    seen.add(o.store_slug);
    kept.push(o);
  }
  return kept.slice(0, most);
}
