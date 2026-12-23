// Pure draft edits for the menu editor (specs/02 §5.1, §12 PATCH …/menu/draft). Structure only: prices, bounds,
// text safety and references are judged later by validateMenu (§7). New stable keys are chosen by the caller
// (core, with crypto randomness) before apply, because domain has no randomness.
import { DomainError } from "../errors.ts";
import type { MenuCategory, MenuContent, MenuItem, MenuModifierGroup, NameTranslations } from "./menu.ts";

/** `sort` may be omitted: an existing entry keeps its place, a new one goes last. */
export type CategoryInput = Omit<MenuCategory, "sort"> & { readonly sort?: number };
export type ItemInput = Omit<MenuItem, "sort"> & { readonly sort?: number };

/**
 * `isNew` says whether the caller created the key for this op. A new key that already exists is a collision
 * (MENU_KEY_EXISTS); an existing key that is missing means the client is editing something that is gone
 * (MENU_UNKNOWN_KEY), usually a stale editor.
 */
export type MenuOp =
  | { readonly op: "upsert_category"; readonly isNew: boolean; readonly category: CategoryInput }
  | { readonly op: "upsert_item"; readonly isNew: boolean; readonly item: ItemInput }
  | { readonly op: "archive_item"; readonly stableKey: string }
  | { readonly op: "upsert_group"; readonly isNew: boolean; readonly group: MenuModifierGroup }
  | { readonly op: "reorder"; readonly target: "categories"; readonly keys: readonly string[] }
  | { readonly op: "reorder"; readonly target: "items"; readonly categoryKey: string; readonly keys: readonly string[] };

/** Not mentioned = unchanged; `{}` clears them. */
const kept = <T extends { readonly nameI18n?: NameTranslations | undefined }>(next: T, before: T | undefined): T =>
  (next.nameI18n === undefined && before?.nameI18n !== undefined ? { ...next, nameI18n: before.nameI18n } : next);

interface Draft {
  categories: MenuCategory[];
  items: MenuItem[];
  groups: MenuModifierGroup[];
}

function checkKey(exists: boolean, isNew: boolean, what: string, key: string): void {
  if (isNew && exists) throw new DomainError("MENU_KEY_EXISTS", `New ${what} key is already in use.`, { key });
  if (!isNew && !exists) throw new DomainError("MENU_UNKNOWN_KEY", `No ${what} with this key in the draft.`, { key });
}

const nextSort = (sorts: readonly number[]): number => (sorts.length === 0 ? 0 : Math.max(...sorts) + 1);

function upsertCategory(d: Draft, isNew: boolean, input: CategoryInput): void {
  const at = d.categories.findIndex((c) => c.key === input.key);
  checkKey(at >= 0, isNew, "category", input.key);
  const existing = d.categories[at];
  const sort = input.sort ?? existing?.sort ?? nextSort(d.categories.map((c) => c.sort));
  const next = kept<MenuCategory>({ key: input.key, name: input.name, nameI18n: input.nameI18n, availableWindows: input.availableWindows, sort }, existing);
  if (existing) d.categories[at] = next;
  else d.categories.push(next);
}

function upsertItem(d: Draft, isNew: boolean, input: ItemInput): void {
  const at = d.items.findIndex((i) => i.stableKey === input.stableKey);
  checkKey(at >= 0, isNew, "item", input.stableKey);
  const existing = d.items[at];
  // Moving an item to another category without a sort puts it last there.
  const keepsPlace = existing !== undefined && existing.categoryKey === input.categoryKey;
  const siblings = d.items.filter((i) => i.categoryKey === input.categoryKey && i.stableKey !== input.stableKey);
  const sort = input.sort ?? (keepsPlace ? existing.sort : nextSort(siblings.map((i) => i.sort)));
  const next = kept<MenuItem>({ ...input, sort }, existing);
  if (existing) d.items[at] = next;
  else d.items.push(next);
}

function archiveItem(d: Draft, stableKey: string): void {
  const at = d.items.findIndex((i) => i.stableKey === stableKey);
  checkKey(at >= 0, false, "item", stableKey);
  d.items.splice(at, 1);
}

function upsertGroup(d: Draft, isNew: boolean, group: MenuModifierGroup): void {
  const at = d.groups.findIndex((g) => g.stableKey === group.stableKey);
  checkKey(at >= 0, isNew, "modifier group", group.stableKey);
  const before = d.groups[at];
  const options = group.options.map((o) => kept(o, before?.options.find((x) => x.stableKey === o.stableKey)));
  const next = kept({ ...group, options }, before);
  if (before) d.groups[at] = next;
  else d.groups.push(next);
}

/** The new order must name exactly the current members, each once; anything else means the editor is stale. */
function orderOf(current: readonly string[], keys: readonly string[]): Map<string, number> {
  const same = keys.length === current.length && new Set(keys).size === keys.length && keys.every((k) => current.includes(k));
  if (!same) throw new DomainError("MENU_REORDER_MISMATCH", "Reorder must list every current entry exactly once.", { expected: current.length });
  return new Map(keys.map((k, i) => [k, i]));
}

function reorder(d: Draft, op: Extract<MenuOp, { op: "reorder" }>): void {
  if (op.target === "categories") {
    const order = orderOf(d.categories.map((c) => c.key), op.keys);
    d.categories = d.categories.map((c) => ({ ...c, sort: order.get(c.key) ?? c.sort }));
    return;
  }
  if (!d.categories.some((c) => c.key === op.categoryKey)) checkKey(false, false, "category", op.categoryKey);
  const order = orderOf(d.items.filter((i) => i.categoryKey === op.categoryKey).map((i) => i.stableKey), op.keys);
  d.items = d.items.map((i) => (i.categoryKey === op.categoryKey ? { ...i, sort: order.get(i.stableKey) ?? i.sort } : i));
}

/** Applies `ops` in order and returns a new MenuContent; the input is never mutated. Throws DomainError on bad keys. */
export function applyMenuOps(content: MenuContent, ops: readonly MenuOp[]): MenuContent {
  const d: Draft = { categories: [...content.categories], items: [...content.items], groups: [...content.groups] };
  for (const op of ops) {
    switch (op.op) {
      case "upsert_category": upsertCategory(d, op.isNew, op.category); break;
      case "upsert_item": upsertItem(d, op.isNew, op.item); break;
      case "archive_item": archiveItem(d, op.stableKey); break;
      case "upsert_group": upsertGroup(d, op.isNew, op.group); break;
      case "reorder": reorder(d, op); break;
    }
  }
  return { categories: d.categories, items: d.items, groups: d.groups };
}
