// STAFF can't open the draft (MANAGER+), but can 86 items: show the live public menu in the same list shape.
import type { MenuWire, PublicMenuResponse } from "@maple/contracts";

export function menuFromPublic(m: PublicMenuResponse): MenuWire {
  return {
    categories: m.categories.map((c, i) => ({ key: c.category_id, name: c.name, sort: i, available_windows: c.available_windows ?? null })),
    items: m.categories.flatMap((c) => c.items.map((it, i) => ({
      stable_key: it.stable_key, category_key: c.category_id, name: it.name, description: it.description, price_cents: it.price_cents,
      tax_category: null, image_url: it.image_url, dietary_tags: it.dietary_tags, allergens: it.allergens === "UNKNOWN" ? null : it.allergens,
      spice_level: it.spice_level, max_qty_per_order: it.max_qty_per_order, group_keys: it.group_keys, sort: i,
    }))),
    groups: m.groups.map((g) => ({
      stable_key: g.stable_key, name: g.name, min_select: g.min_select, max_select: g.max_select, max_qty_per_option: g.max_qty_per_option,
      options: g.options.map((o, i) => ({
        stable_key: o.stable_key, name: o.name, price_delta_cents: o.price_delta_cents, is_default: o.is_default, allergens: o.allergens === "UNKNOWN" ? null : o.allergens, nested_group_key: o.nested_group_key, sort: i,
      })),
    })),
  };
}
