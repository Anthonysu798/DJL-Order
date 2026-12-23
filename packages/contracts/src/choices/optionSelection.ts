// Option choices in the item sheet, as pure functions over an immutable selection (group → option → quantity).
// Nested groups (an option that opens another group) are active only while their parent option is chosen.
// The price shown is a preview sum of server values; the cart response is the truth (AGENTS §5).
// Shared by the chat widget and the website, so both ask for the same choices and show the same preview.
import type { PublicGroup } from "../catalog/index.ts";

/** What the choices need to know about an item. */
export interface ChoiceItem { readonly priceCents: number; readonly groupKeys: readonly string[] }
export type ChoiceGroup = PublicGroup;

export type Selection = ReadonlyMap<string, ReadonlyMap<string, number>>;
type Groups = ReadonlyMap<string, ChoiceGroup>;

export interface CartOptionChoice {
  readonly group_key: string;
  readonly option_key: string;
  readonly quantity: number;
}

export function groupCount(sel: Selection, groupKey: string): number {
  let n = 0;
  for (const q of sel.get(groupKey)?.values() ?? []) n += q;
  return n;
}

export function activeGroupKeys(item: ChoiceItem, groups: Groups, sel: Selection): readonly string[] {
  const out: string[] = [];
  const queue = [...item.groupKeys];
  while (queue.length > 0 && out.length < 40) {
    const key = queue.shift();
    if (key === undefined || out.includes(key) || !groups.has(key)) continue;
    out.push(key);
    for (const opt of groups.get(key)?.options ?? []) {
      if (opt.nested_group_key && (sel.get(key)?.get(opt.stable_key) ?? 0) > 0) queue.push(opt.nested_group_key);
    }
  }
  return out;
}

function withGroup(sel: Selection, groupKey: string, options: ReadonlyMap<string, number>): Selection {
  const next = new Map(sel);
  next.set(groupKey, options);
  return next;
}

export function initialSelection(item: ChoiceItem, groups: Groups): Selection {
  let sel: Selection = new Map();
  // Two passes reach defaults inside nested groups opened by a default option.
  for (let pass = 0; pass < 2; pass++) {
    for (const key of activeGroupKeys(item, groups, sel)) {
      const group = groups.get(key);
      if (!group || sel.has(key)) continue;
      const defaults = group.options.filter((o) => o.is_default && o.available).slice(0, group.max_select);
      sel = withGroup(sel, key, new Map(defaults.map((o) => [o.stable_key, 1])));
    }
  }
  return sel;
}

/** Radio/checkbox choice. Single-choice groups replace; multi-choice groups refuse to go past max_select. */
export function chooseOption(sel: Selection, group: ChoiceGroup, optionKey: string, checked: boolean): Selection {
  const current = sel.get(group.stable_key) ?? new Map<string, number>();
  if (!checked) {
    const next = new Map(current);
    next.delete(optionKey);
    return withGroup(sel, group.stable_key, next);
  }
  if (group.max_select === 1) return withGroup(sel, group.stable_key, new Map([[optionKey, 1]]));
  if (current.has(optionKey) || groupCount(sel, group.stable_key) >= group.max_select) return sel;
  return withGroup(sel, group.stable_key, new Map([...current, [optionKey, 1]]));
}

/** Stepper quantity for one option, clamped to max_qty_per_option and the group's max_select. */
export function setOptionQuantity(sel: Selection, group: ChoiceGroup, optionKey: string, qty: number): Selection {
  const current = sel.get(group.stable_key) ?? new Map<string, number>();
  const others = groupCount(sel, group.stable_key) - (current.get(optionKey) ?? 0);
  const clamped = Math.max(0, Math.min(qty, group.max_qty_per_option, group.max_select - others));
  const next = new Map(current);
  if (clamped === 0) next.delete(optionKey);
  else next.set(optionKey, clamped);
  return withGroup(sel, group.stable_key, next);
}

/** Active groups still short of their minimum, in display order. */
export function missingGroups(item: ChoiceItem, groups: Groups, sel: Selection): readonly string[] {
  return activeGroupKeys(item, groups, sel).filter((k) => groupCount(sel, k) < (groups.get(k)?.min_select ?? 0));
}

export function toCartOptions(item: ChoiceItem, groups: Groups, sel: Selection): readonly CartOptionChoice[] {
  const out: CartOptionChoice[] = [];
  for (const key of activeGroupKeys(item, groups, sel)) {
    for (const [option, quantity] of sel.get(key) ?? []) {
      if (quantity > 0) out.push({ group_key: key, option_key: option, quantity });
    }
  }
  return out;
}

/** Preview only: base price plus chosen option deltas, times quantity. All inputs are server integer cents. */
export function previewCents(item: ChoiceItem, groups: Groups, sel: Selection, quantity: number): number {
  let unit = item.priceCents;
  for (const choice of toCartOptions(item, groups, sel)) {
    const opt = groups.get(choice.group_key)?.options.find((o) => o.stable_key === choice.option_key);
    unit += (opt?.price_delta_cents ?? 0) * choice.quantity;
  }
  return unit * quantity;
}
