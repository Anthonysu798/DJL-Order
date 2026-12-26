// A dish's modifier groups (https://developers.deliverect.com/v3.0-ordering-experience/docs/how-to-handle-modifer-groups).
// What we can't offer truthfully leaves the dish out instead of selling it wrongly: a required choice inside a choice, some
// free toppings ("maxFree": our price would be too high), a required group nobody can fill.
import type { MenuModifierGroup, MenuOption } from "@maple/domain";
import type { ExternalMapping } from "../types.ts";
import type { DvEntry, DvMenu } from "./deliverectSchemas.ts";
import { entryAt, keyPart, optionId } from "./deliverectText.ts";

const MAX_QTY = 10; // modifier_groups.max_qty_per_option CHECK (01 §3)
const MAX_OPTION_CENTS = 10_000;
const MIN_OPTION_CENTS = -5_000;

export type DishGroups =
  | { readonly ok: true; readonly groups: readonly MenuModifierGroup[]; readonly mappings: readonly ExternalMapping[] }
  | { readonly ok: false; readonly why: string };

const entryOf = (menu: DvMenu, id: string): DvEntry | undefined => entryAt(menu.modifiers, id) ?? entryAt(menu.products, id);

/** A choice that opens another choice: fine to leave the inner one out only when it is optional. */
const needsMore = (menu: DvMenu, o: DvEntry): boolean => o.subProducts.some((id) => (entryAt(menu.modifierGroups, id)?.min ?? 0) > 0);

function optionsOf(menu: DvMenu, group: DvEntry): { readonly options: MenuOption[]; readonly mappings: ExternalMapping[]; readonly dropped: boolean } {
  const options: MenuOption[] = [];
  const mappings: ExternalMapping[] = [];
  const seen = new Set<string>();
  let dropped = false;
  for (const id of group.subProducts) {
    const o = entryOf(menu, id);
    if (!o || o.visible === false || o.plu === "" || seen.has(o.plu)) continue;
    if (o.price === null || o.price < MIN_OPTION_CENTS || o.price > MAX_OPTION_CENTS || o.name.trim() === "" || needsMore(menu, o)) { dropped = true; continue; }
    seen.add(o.plu);
    const stableKey = `dv:OPT:${keyPart(group.plu)}.${keyPart(o.plu)}`;
    options.push({ stableKey, name: o.name, priceDeltaCents: o.price, isDefault: o.defaultQuantity > 0, allergens: null, nestedGroupKey: null, sort: options.length });
    mappings.push({ entity: "MODIFIER_OPTION", stableKey, externalId: optionId(group.plu, o.plu), externalVersion: o.referenceId || o.plu });
  }
  return { options, mappings, dropped };
}

/** `max` 0 or left out: no limit. "Different options" rules fit our model only when nothing may be taken twice. */
function bounds(g: DvEntry, count: number): { readonly min: number; readonly max: number; readonly qty: number } {
  const unique = g.minUniqueOptions > 1 || (g.maxUniqueOptions > 0 && g.maxUniqueOptions < count);
  const qty = unique ? 1 : Math.max(1, Math.min(MAX_QTY, g.multiMax, g.max > 0 ? g.max : MAX_QTY));
  const limit = Math.min(g.max > 0 ? g.max : count * qty, count * qty, g.maxUniqueOptions > 0 && unique ? g.maxUniqueOptions : Number.MAX_SAFE_INTEGER);
  return { min: Math.max(g.min, g.minUniqueOptions), max: limit, qty };
}

export function mapDishGroups(menu: DvMenu, dish: DvEntry): DishGroups {
  const groups: MenuModifierGroup[] = [];
  const mappings: ExternalMapping[] = [];
  for (const id of dish.subProducts) {
    const g = entryAt(menu.modifierGroups, id);
    if (!g || g.visible === false) continue;
    const { options, mappings: optionMappings, dropped } = optionsOf(menu, g);
    if (g.maxFree > 0 && options.some((o) => o.priceDeltaCents !== 0)) return { ok: false, why: "some choices are free up to a number" };
    const b = bounds(g, options.length);
    if (options.length === 0) {
      if (g.min > 0) return { ok: false, why: "a required choice has nothing to choose" };
      continue;
    }
    if (b.min > b.max || (dropped && b.min > options.length)) return { ok: false, why: "a required choice can't be filled" };
    const key = g.plu === "" ? `x.${keyPart(dish.plu)}` : keyPart(g.plu);
    groups.push({ stableKey: `dv:GRP:${key}`, name: g.name.trim() || "Options", minSelect: b.min, maxSelect: b.max, maxQtyPerOption: b.qty, options });
    mappings.push(...optionMappings);
  }
  return { ok: true, groups, mappings };
}
