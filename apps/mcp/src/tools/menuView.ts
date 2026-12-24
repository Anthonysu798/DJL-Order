// Public menu (core) → compact get_restaurant_menu output (06 §5.2). structuredContent stays under 4 KB: at most
// MAX_ITEMS entries, chosen by the caller's category or query; the full tree goes to the menu widget via _meta.
import type { PublicItem, PublicMenuResponse } from "@maple/contracts";
import { getTranslator } from "@maple/i18n/server";
import { DEFAULT_LOCALE, type Locale } from "@maple/i18n/server";

const MAX_ITEMS = 30;
const MAX_RANKED = 10;

export interface MenuFilter {
  readonly category_id?: string | undefined;
  readonly query?: string | undefined;
  readonly sort?: "MENU" | "PRICE_LOW" | "PRICE_HIGH" | "POPULAR" | undefined;
}

/** EC-186: the name as the restaurant lists it, plus its own translation for this user. */
export function translated(entry: Pick<PublicItem, "name" | "name_i18n">, locale: Locale): { readonly translated_name?: string } {
  const text = entry.name_i18n?.[locale];
  return text && text !== entry.name ? { translated_name: text } : {};
}

const namesOf = (i: PublicItem) => [i.name, ...Object.values(i.name_i18n ?? {})].join(" ").toLocaleLowerCase();

const entry = (i: PublicItem, locale: Locale, short: boolean) => ({
  item_key: i.stable_key, name: i.name, ...translated(i, locale), price_cents: i.price_cents, available: i.available, has_required_options: i.has_required_options,
  ...(short && i.description_short ? { short: i.description_short.slice(0, 80) } : {}), ...(i.popular_rank ? { popular: true as const } : {}),
});

type Placed = { readonly item: PublicItem; readonly category: string };
const ORDER = {
  PRICE_LOW: (a: Placed, b: Placed) => a.item.price_cents - b.item.price_cents,
  PRICE_HIGH: (a: Placed, b: Placed) => b.item.price_cents - a.item.price_cents,
  POPULAR: (a: Placed, b: Placed) => (a.item.popular_rank ?? 9) - (b.item.popular_rank ?? 9),
} as const;

/** "The cheapest", "the most expensive", "what's good here": from the whole menu, only what can be ordered now (EC-239). */
function ranked(items: readonly Placed[], sort: keyof typeof ORDER, locale: Locale) {
  return items.filter(({ item }) => item.available && (sort !== "POPULAR" || item.popular_rank !== undefined)).sort(ORDER[sort]).slice(0, MAX_RANKED)
    .map(({ item, category }) => ({
      ...entry(item, locale, true), category, ...(item.dietary_tags.length > 0 ? { dietary_tags: [...item.dietary_tags] } : {}),
      ...(item.spice_level === null ? {} : { spice_level: item.spice_level }),
    }));
}

export function compactMenu(menu: PublicMenuResponse, filter: MenuFilter, locale: Locale = DEFAULT_LOCALE) {
  const q = filter.query?.toLocaleLowerCase();
  const sort = filter.sort && filter.sort !== "MENU" ? filter.sort : null;
  let budget = sort ? 0 : MAX_ITEMS; // a sorted answer is the short list, not the list twice
  const placed: Placed[] = [];
  let truncated = false;
  const categories = menu.categories
    .filter((c) => !filter.category_id || c.category_id === filter.category_id)
    .map((c) => {
      const matching = c.items.filter((i) => !q || namesOf(i).includes(q) || (i.description_short ?? "").toLocaleLowerCase().includes(q));
      placed.push(...matching.map((item) => ({ item, category: c.name })));
      const shown = matching.slice(0, Math.max(0, budget));
      budget -= shown.length;
      if (shown.length < matching.length) truncated = true;
      return {
        category_id: c.category_id, name: c.name, served_now: c.served_now, item_count: matching.length,
        items: shown.map((i) => entry(i, locale, Boolean(q))),
      };
    })
    .filter((c) => c.item_count > 0 || !q)
    .slice(0, 40);
  const s = menu.store;
  return {
    store: {
      store_slug: s.slug, name: s.name, city: s.city, open_now: s.open_now, ordering: s.ordering, ...(s.opens_at ? { opens_at: s.opens_at } : {}), accepts_pickup: s.accepts_pickup,
      accepts_delivery: s.accepts_delivery, prep_time_minutes: s.prep_time_minutes, service_fee_cents: s.service_fee_cents,
    },
    categories, ...(sort ? { ranked: ranked(placed, sort, locale), ranked_by: sort } : {}), truncated, allergen_note: getTranslator(locale)("agent.widget.allergenNote"),
  };
}

export function findItem(menu: PublicMenuResponse, itemKey: string) {
  return menu.categories.flatMap((c) => c.items).find((i) => i.stable_key === itemKey);
}
