// Lookups over a CartMenu, and option validation shared by add/replace (CART-007) and quoting.
import { DomainError } from "../errors.ts";
import { requiredChoiceSoldOut, type MenuItem, type MenuModifierGroup, type MenuOption } from "../catalog/index.ts";
import type { Cents } from "../money/index.ts";
import type { CartMenu, CartOptionPick } from "./types.ts";

export interface MenuIndex {
  readonly menu: CartMenu;
  readonly items: ReadonlyMap<string, MenuItem>;
  readonly groups: ReadonlyMap<string, MenuModifierGroup>;
}

export function indexMenu(menu: CartMenu): MenuIndex {
  return {
    menu,
    items: new Map(menu.content.items.map((i) => [i.stableKey, i])),
    groups: new Map(menu.content.groups.map((g) => [g.stableKey, g])),
  };
}

/** The item, if it exists and is orderable right now; otherwise ITEM_UNAVAILABLE (same error either way: no oracle). */
export function orderableItem(index: MenuIndex, itemKey: string): MenuItem & { readonly priceCents: number } {
  const item = index.items.get(itemKey);
  if (!item || item.priceCents === null || index.menu.unavailableItems.has(itemKey) || requiredChoiceSoldOut(item, index.groups, index.menu.unavailableOptions)) {
    throw new DomainError("ITEM_UNAVAILABLE", "That item is not available right now", { item_key: itemKey });
  }
  return { ...item, priceCents: item.priceCents };
}

function findOption(group: MenuModifierGroup, optionKey: string): MenuOption | undefined {
  return group.options.find((o) => o.stableKey === optionKey);
}

function invalid(message: string, details: Record<string, unknown>): never {
  throw new DomainError("INVALID_OPTION", message, details);
}

/** Groups an item may use: its own, plus nested groups opened by a chosen option. */
function allowedGroups(index: MenuIndex, item: MenuItem, picks: readonly CartOptionPick[]): Set<string> {
  const allowed = new Set(item.groupKeys);
  for (const pick of picks) {
    const group = index.groups.get(pick.groupKey);
    const nested = group ? findOption(group, pick.optionKey)?.nestedGroupKey : null;
    if (nested && allowed.has(pick.groupKey)) allowed.add(nested);
  }
  return allowed;
}

/**
 * CART-007 at edit time: each option belongs to one of the item's groups, is available, respects max_qty_per_option,
 * and no group exceeds max_select. `min_select` is checked later by `missingRequiredGroups` (the agent may add, then fix).
 */
export function validateOptions(index: MenuIndex, item: MenuItem, picks: readonly CartOptionPick[]): void {
  const allowed = allowedGroups(index, item, picks);
  const seen = new Set<string>();
  const perGroup = new Map<string, number>();
  for (const pick of picks) {
    const id = `${pick.groupKey}/${pick.optionKey}`;
    if (seen.has(id)) invalid("An option was chosen twice", { group_key: pick.groupKey, option_key: pick.optionKey });
    seen.add(id);
    const group = index.groups.get(pick.groupKey);
    if (!group || !allowed.has(pick.groupKey)) invalid("That option group does not belong to this item", { group_key: pick.groupKey, valid_groups: [...allowed] });
    const option = findOption(group, pick.optionKey);
    if (!option) invalid("That option is not in this group", { group_key: pick.groupKey, valid_options: group.options.map((o) => o.stableKey) });
    if (index.menu.unavailableOptions.has(pick.optionKey)) {
      throw new DomainError("ITEM_UNAVAILABLE", "That option is sold out", { option_key: pick.optionKey });
    }
    if (!Number.isInteger(pick.qty) || pick.qty < 1 || pick.qty > group.maxQtyPerOption) {
      invalid("Option quantity is out of range", { option_key: pick.optionKey, max: group.maxQtyPerOption });
    }
    perGroup.set(pick.groupKey, (perGroup.get(pick.groupKey) ?? 0) + pick.qty);
  }
  for (const [groupKey, count] of perGroup) {
    const group = index.groups.get(groupKey);
    if (group && count > group.maxSelect) invalid(`Choose at most ${group.maxSelect} in this group`, { group_key: groupKey, max: group.maxSelect });
  }
}

/** Unit price of a line: item price plus option deltas × their quantities (never negative). */
export function lineUnitCents(index: MenuIndex, itemKey: string, picks: readonly CartOptionPick[]): Cents {
  const item = index.items.get(itemKey);
  let unit = BigInt(item?.priceCents ?? 0);
  for (const pick of picks) {
    const option = index.groups.get(pick.groupKey)?.options.find((o) => o.stableKey === pick.optionKey);
    unit += BigInt(option?.priceDeltaCents ?? 0) * BigInt(pick.qty);
  }
  return unit < 0n ? 0n : unit;
}

/** Required groups (min_select > 0) the line has not satisfied, including nested groups its options opened. */
export function missingRequiredGroups(index: MenuIndex, itemKey: string, picks: readonly CartOptionPick[]): string[] {
  const item = index.items.get(itemKey);
  if (!item) return [];
  const missing: string[] = [];
  for (const groupKey of allowedGroups(index, item, picks)) {
    const group = index.groups.get(groupKey);
    if (!group || group.minSelect === 0) continue;
    const count = picks.filter((p) => p.groupKey === groupKey).reduce((n, p) => n + p.qty, 0);
    if (count < group.minSelect) missing.push(groupKey);
  }
  return missing;
}
