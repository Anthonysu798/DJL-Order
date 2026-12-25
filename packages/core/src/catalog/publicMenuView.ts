// Builds the public menu (specs/02 §4, §6; 06 §5.2; CAT-010, AT-005, AT-008) from content + overlay. Pure.
import { ALLERGEN_DISCLAIMER_KEY, publicPhotoUrl, type PublicCategory, type PublicGroup, type PublicItem, type PublicMenuResponse } from "@maple/contracts";
import { names } from "./menuWire.ts";
import { isWithinWindows, requiredChoiceSoldOut, type MenuContent, type MenuItem, type MenuModifierGroup } from "@maple/domain";

export interface Overlay {
  readonly items: ReadonlySet<string>;
  readonly options: ReadonlySet<string>;
}

const SHORT = 140;
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

function short(text: string | null): string | null {
  if (text === null) return null;
  const parts = Array.from(graphemes.segment(text), (s) => s.segment);
  return parts.length <= SHORT ? text : `${parts.slice(0, SHORT - 1).join("").trimEnd()}…`;
}

function publicItem(i: MenuItem, priceCents: number, servedNow: boolean, overlay: Overlay, groups: ReadonlyMap<string, MenuModifierGroup>, popular: readonly string[]): PublicItem {
  const rank = popular.indexOf(i.stableKey) + 1;
  const soldOut = overlay.items.has(i.stableKey) || requiredChoiceSoldOut(i, groups, overlay.options);
  return {
    stable_key: i.stableKey, name: i.name, ...names(i), description_short: short(i.description), description: i.description, price_cents: priceCents,
    image_url: i.imageUrl, available: !soldOut && servedNow,
    unavailable_reason: soldOut ? "SOLD_OUT" : servedNow ? null : "NOT_SERVED_NOW",
    has_required_options: i.groupKeys.some((k) => (groups.get(k)?.minSelect ?? 0) >= 1), group_keys: [...i.groupKeys], dietary_tags: [...i.dietaryTags],
    // CAT-010 / AT-008: NULL is UNKNOWN, never an empty list.
    allergens: i.allergens === null ? "UNKNOWN" : [...i.allergens],
    spice_level: i.spiceLevel, ...(rank > 0 ? { popular_rank: rank } : {}), max_qty_per_order: i.maxQtyPerOrder,
  };
}

export interface PublicMenuInput {
  readonly store: PublicMenuResponse["store"];
  readonly versionId: string;
  readonly content: MenuContent;
  readonly overlay: Overlay;
  readonly now: Date;
  /** Dish keys in the most orders lately, first is most (EC-239). */
  readonly popular?: readonly string[];
  /** Given (the website): a dish photo is null unless it is on one of these hosts. Not given: as stored. */
  readonly photoHosts?: readonly string[];
}

export function publicMenuView({ store, versionId, content, overlay, now, popular = [], photoHosts }: PublicMenuInput): PublicMenuResponse {
  const byKey = new Map(content.groups.map((g) => [g.stableKey, g]));
  const photo = (url: string | null) => (photoHosts ? publicPhotoUrl(url, photoHosts) : url);
  const categories: PublicCategory[] = [...content.categories].sort((a, b) => a.sort - b.sort).map((c) => {
    const servedNow = isWithinWindows(c.availableWindows, now, store.timezone);
    const items = content.items
      .filter((i) => i.categoryKey === c.key)
      .sort((a, b) => a.sort - b.sort || (a.stableKey < b.stableKey ? -1 : 1))
      .flatMap((i) => (i.priceCents === null ? [] : [{ ...publicItem(i, i.priceCents, servedNow, overlay, byKey, popular), image_url: photo(i.imageUrl) }]));
    const windows = c.availableWindows?.map((w) => ({ days: [...w.days], from: w.from, to: w.to }));
    return { category_id: c.key, name: c.name, ...names(c), ...(windows ? { available_windows: windows } : {}), served_now: servedNow, items };
  });
  const groups: PublicGroup[] = content.groups.map((g) => ({
    stable_key: g.stableKey, name: g.name, ...names(g), min_select: g.minSelect, max_select: g.maxSelect, max_qty_per_option: g.maxQtyPerOption,
    options: [...g.options].sort((a, b) => a.sort - b.sort).map((o) => ({
      stable_key: o.stableKey, name: o.name, ...names(o), price_delta_cents: o.priceDeltaCents, is_default: o.isDefault,
      available: !overlay.options.has(o.stableKey), allergens: o.allergens === null ? "UNKNOWN" : [...o.allergens], nested_group_key: o.nestedGroupKey,
    })),
  }));
  return { store, menu_version_id: versionId, categories, groups, allergen_disclaimer: ALLERGEN_DISCLAIMER_KEY };
}
