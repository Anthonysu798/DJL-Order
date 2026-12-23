// Public menu (core) → compact get_restaurant_menu output (06 §5.2). structuredContent stays under 4 KB: at most
// MAX_ITEMS entries, chosen by the caller's category or query; the full tree goes to the menu widget via _meta.
import type { PublicItem, PublicMenuResponse } from "@maple/contracts";
import { getTranslator } from "@maple/i18n/server";
import { DEFAULT_LOCALE, type Locale } from "@maple/i18n/server";

const MAX_ITEMS = 30;

export interface MenuFilter {
  readonly category_id?: string | undefined;
  readonly query?: string | undefined;
}

/** EC-186: the name as the restaurant lists it, plus its own translation for this user. */
export function translated(entry: Pick<PublicItem, "name" | "name_i18n">, locale: Locale): { readonly translated_name?: string } {
  const text = entry.name_i18n?.[locale];
  return text && text !== entry.name ? { translated_name: text } : {};
}

const namesOf = (i: PublicItem) => [i.name, ...Object.values(i.name_i18n ?? {})].join(" ").toLocaleLowerCase();

export function compactMenu(menu: PublicMenuResponse, filter: MenuFilter, locale: Locale = DEFAULT_LOCALE) {
  const q = filter.query?.toLocaleLowerCase();
  let budget = MAX_ITEMS;
  let truncated = false;
  const categories = menu.categories
    .filter((c) => !filter.category_id || c.category_id === filter.category_id)
    .map((c) => {
      const matching = c.items.filter((i) => !q || namesOf(i).includes(q) || (i.description_short ?? "").toLocaleLowerCase().includes(q));
      const shown = matching.slice(0, Math.max(0, budget));
      budget -= shown.length;
      if (shown.length < matching.length) truncated = true;
      return {
        category_id: c.category_id, name: c.name, served_now: c.served_now, item_count: matching.length,
        items: shown.map((i) => ({
          item_key: i.stable_key, name: i.name, ...translated(i, locale), price_cents: i.price_cents, available: i.available, has_required_options: i.has_required_options,
          ...(q && i.description_short ? { short: i.description_short.slice(0, 80) } : {}),
        })),
      };
    })
    .filter((c) => c.item_count > 0 || !q)
    .slice(0, 40);
  const s = menu.store;
  return {
    store: {
      store_slug: s.slug, name: s.name, city: s.city, open_now: s.open_now, ordering: s.ordering, ...(s.opens_at ? { opens_at: s.opens_at } : {}), accepts_pickup: s.accepts_pickup,
      accepts_delivery: s.accepts_delivery, prep_time_minutes: s.prep_time_minutes,
    },
    categories, truncated, allergen_note: getTranslator(locale)("agent.widget.allergenNote"),
  };
}

export function findItem(menu: PublicMenuResponse, itemKey: string) {
  return menu.categories.flatMap((c) => c.items).find((i) => i.stable_key === itemKey);
}
