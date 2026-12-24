// The menu as the widget draws it. Built from the full tree in `_meta["maple/menu"]` when the server sent it (option
// groups included), else from the compact structuredContent (items only; items that need options cannot be configured).
import type { AllergenAnswer } from "@maple/contracts/choices";
import type { CompactMenu, FullMenu, FullMenuGroup } from "../../payloads/index.ts";

export interface MenuItemModel {
  readonly key: string;
  readonly name: string;
  readonly description: string | null;
  readonly priceCents: number;
  readonly available: boolean;
  readonly unavailableReason: "SOLD_OUT" | "NOT_SERVED_NOW" | null;
  readonly groupKeys: readonly string[];
  readonly maxQty: number;
  readonly spice: number;
  readonly popular: boolean;
  /** The dish itself, without its options. */
  readonly allergens: AllergenAnswer;
  /** False when the item needs option choices we do not have (compact menu only). */
  readonly configurable: boolean;
}

export interface MenuCategoryModel {
  readonly id: string;
  readonly name: string;
  readonly servedNow: boolean;
  readonly items: readonly MenuItemModel[];
}

export interface MenuModel {
  readonly storeSlug: string;
  readonly storeName: string;
  /** Added once per order on top of the prices; 0 when the customer doesn't pay it (S4). */
  readonly serviceFeeCents: number;
  readonly categories: readonly MenuCategoryModel[];
  readonly groups: ReadonlyMap<string, FullMenuGroup>;
}

function fromFull(compact: CompactMenu, full: FullMenu): MenuModel {
  return {
    storeSlug: compact.store.store_slug,
    storeName: full.store.name,
    serviceFeeCents: full.store.service_fee_cents,
    groups: new Map(full.groups.map((g) => [g.stable_key, g])),
    categories: full.categories.map((c) => ({
      id: c.category_id, name: c.name, servedNow: c.served_now,
      items: c.items.map((i) => ({
        key: i.stable_key, name: i.name, description: i.description_short ?? null, priceCents: i.price_cents,
        available: i.available, unavailableReason: i.unavailable_reason, groupKeys: i.group_keys,
        maxQty: i.max_qty_per_order, spice: i.spice_level ?? 0, popular: i.popular_rank !== undefined, allergens: i.allergens, configurable: true,
      })),
    })),
  };
}

function fromCompact(compact: CompactMenu): MenuModel {
  return {
    storeSlug: compact.store.store_slug,
    storeName: compact.store.name,
    serviceFeeCents: compact.store.service_fee_cents,
    groups: new Map(),
    categories: compact.categories.map((c) => ({
      id: c.category_id, name: c.name, servedNow: c.served_now,
      items: c.items.map((i) => ({
        key: i.item_key, name: i.name, description: i.short ?? null, priceCents: i.price_cents, available: i.available,
        unavailableReason: i.available ? null : c.served_now ? "SOLD_OUT" : "NOT_SERVED_NOW",
        groupKeys: [], maxQty: 20, spice: 0, popular: i.popular === true, allergens: "UNKNOWN", configurable: !i.has_required_options,
      })),
    })),
  };
}

export function buildMenuModel(compact: CompactMenu, full: FullMenu | null): MenuModel {
  return full ? fromFull(compact, full) : fromCompact(compact);
}

/** Categories narrowed to one chip and/or a search query (name or description, case-insensitive). Empty ones drop out. */
export function filterMenu(model: MenuModel, categoryId: string | null, query: string): readonly MenuCategoryModel[] {
  const q = query.trim().toLocaleLowerCase();
  return model.categories
    .filter((c) => categoryId === null || c.id === categoryId)
    .map((c) => ({
      ...c,
      items: q ? c.items.filter((i) => `${i.name} ${i.description ?? ""}`.toLocaleLowerCase().includes(q)) : c.items,
    }))
    .filter((c) => c.items.length > 0);
}

/** The first `limit` dishes, still under their sections, and how many are left out: a chat card stays short. */
export function firstItems(categories: readonly MenuCategoryModel[], limit: number): { readonly shown: readonly MenuCategoryModel[]; readonly hidden: number } {
  let left = limit;
  const shown = categories.map((c) => {
    const items = c.items.slice(0, Math.max(0, left));
    left -= items.length;
    return { ...c, items };
  }).filter((c) => c.items.length > 0);
  const count = (list: readonly MenuCategoryModel[]) => list.reduce((n, c) => n + c.items.length, 0);
  return { shown, hidden: count(categories) - count(shown) };
}

/** The short list the assistant asked for (cheapest, dearest, most ordered), in the server's order. */
export function rankedItems(model: MenuModel, compact: CompactMenu): readonly { readonly item: MenuItemModel; readonly category: string }[] {
  return (compact.ranked ?? []).flatMap((r) => {
    const item = findItem(model, r.item_key);
    return item ? [{ item, category: r.category }] : [];
  });
}

export function findItem(model: MenuModel, key: string): MenuItemModel | null {
  for (const c of model.categories) {
    const hit = c.items.find((i) => i.key === key);
    if (hit) return hit;
  }
  return null;
}
