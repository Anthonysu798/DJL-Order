// Rows of a menu spreadsheet → edits to the current draft (specs/02 §5.2). An upload adds and updates, it never removes:
// an item with the same category and name keeps its key (so its photo, "sold out" state and price-change check survive),
// and a blank cell leaves what is already there.
import type { MenuContent, MenuItem, MenuModifierGroup, MenuOption } from "../menu.ts";
import type { MenuOp } from "../menuOps.ts";
import { nameKey, type CsvGroup } from "./cellValues.ts";
import type { CsvItem } from "./menuCsv.ts";

/** New keys come from the caller: domain has no randomness. */
export interface CsvKeys { readonly category: () => string; readonly named: (name: string) => string }
export interface CsvPlan { readonly ops: readonly MenuOp[]; readonly added: number; readonly updated: number }

const NEW_ITEM_MAX_QTY = 20;
const shape = (g: CsvGroup): string => JSON.stringify([nameKey(g.name), g.minSelect, g.maxSelect, g.options.map((o) => [nameKey(o.name), o.priceDeltaCents])]);
const itemKey = (categoryKey: string, name: string): string => `${categoryKey}\n${nameKey(name)}`;

class GroupBook {
  readonly ops: MenuOp[] = [];
  private readonly made = new Map<string, string>();
  private readonly byKey: Map<string, MenuModifierGroup>;
  private readonly users = new Map<string, Set<string>>();
  private readonly wanted = new Map<string, Set<string>>();
  private readonly keys: CsvKeys;

  constructor(content: MenuContent, keys: CsvKeys) {
    this.keys = keys;
    this.byKey = new Map(content.groups.map((g) => [g.stableKey, g]));
    for (const i of content.items) for (const k of i.groupKeys) this.users.set(k, (this.users.get(k) ?? new Set()).add(i.stableKey));
  }

  /** First pass: which definitions this file gives each group already on the menu, and by which items. */
  note(item: MenuItem, groups: readonly CsvGroup[]): void {
    for (const g of groups) {
      const current = this.attached(item, g);
      if (!current) continue;
      this.wanted.set(current.stableKey, (this.wanted.get(current.stableKey) ?? new Set()).add(shape(g)));
      this.users.get(current.stableKey)?.delete(item.stableKey);
    }
  }

  private attached(item: MenuItem | undefined, g: CsvGroup): MenuModifierGroup | undefined {
    return item?.groupKeys.map((k) => this.byKey.get(k)).find((x) => x !== undefined && nameKey(x.name) === nameKey(g.name));
  }

  /** Items share a group when the file spells it the same way. A shared group changes only if every item using it agrees. */
  keyFor(item: MenuItem | undefined, g: CsvGroup): string {
    const known = this.made.get(shape(g));
    if (known) return known;
    const current = this.attached(item, g);
    const alone = current && this.wanted.get(current.stableKey)?.size === 1 && this.users.get(current.stableKey)?.size === 0;
    const key = current && alone ? this.update(current, g) : this.same(g) ?? this.create(g);
    this.made.set(shape(g), key);
    return key;
  }

  private same(g: CsvGroup): string | undefined {
    return [...this.byKey.values()].find((x) => shape(x) === shape(g))?.stableKey;
  }

  private option(o: CsvGroup["options"][number], sort: number, before: MenuOption | undefined): MenuOption {
    const base = before ?? { stableKey: this.keys.named(o.name), isDefault: false, allergens: null, nestedGroupKey: null };
    return { ...base, name: o.name, priceDeltaCents: o.priceDeltaCents, sort };
  }

  private update(current: MenuModifierGroup, g: CsvGroup): string {
    if (shape(current) === shape(g)) return current.stableKey;
    const options = g.options.map((o, sort) => this.option(o, sort, current.options.find((x) => nameKey(x.name) === nameKey(o.name))));
    this.ops.push({ op: "upsert_group", isNew: false, group: { ...current, minSelect: g.minSelect, maxSelect: g.maxSelect, options } });
    return current.stableKey;
  }

  private create(g: CsvGroup): string {
    const stableKey = this.keys.named(g.name);
    const options = g.options.map((o, sort) => this.option(o, sort, undefined));
    this.ops.push({ op: "upsert_group", isNew: true, group: { stableKey, name: g.name, minSelect: g.minSelect, maxSelect: g.maxSelect, maxQtyPerOption: 1, options } });
    return stableKey;
  }
}

function merged(row: CsvItem, before: MenuItem | undefined, categoryKey: string, groupKeys: readonly string[], keys: CsvKeys): MenuOp {
  const facts = {
    categoryKey, priceCents: row.priceCents, description: row.description ?? before?.description ?? null, imageUrl: row.imageUrl ?? before?.imageUrl ?? null,
    taxCategory: row.taxCategory ?? before?.taxCategory ?? "PREPARED_FOOD" as const, allergens: row.allergens ?? before?.allergens ?? null,
    dietaryTags: row.dietaryTags.length > 0 ? row.dietaryTags : before?.dietaryTags ?? [], groupKeys: row.groups.length > 0 ? groupKeys : before?.groupKeys ?? [],
  };
  if (before) return { op: "upsert_item", isNew: false, item: { ...before, ...facts } };
  return { op: "upsert_item", isNew: true, item: { ...facts, stableKey: keys.named(row.name), name: row.name, spiceLevel: null, maxQtyPerOrder: NEW_ITEM_MAX_QTY } };
}

export function csvMenuOps(content: MenuContent, rows: readonly CsvItem[], keys: CsvKeys): CsvPlan {
  const categories = new Map([...content.categories].reverse().map((c) => [nameKey(c.name), c.key])); // the first of two alike wins
  const newCategories: MenuOp[] = [];
  const placed = rows.map((row) => {
    const known = categories.get(nameKey(row.category));
    if (known !== undefined) return { row, categoryKey: known };
    const key = keys.category();
    categories.set(nameKey(row.category), key);
    newCategories.push({ op: "upsert_category", isNew: true, category: { key, name: row.category, availableWindows: null } });
    return { row, categoryKey: key };
  });
  const existing = new Map([...content.items].reverse().map((i) => [itemKey(i.categoryKey, i.name), i]));
  const joined = placed.map((p) => ({ ...p, before: existing.get(itemKey(p.categoryKey, p.row.name)) }));
  const book = new GroupBook(content, keys);
  for (const j of joined) if (j.before) book.note(j.before, j.row.groups);
  const items = joined.map((j) => merged(j.row, j.before, j.categoryKey, j.row.groups.map((g) => book.keyFor(j.before, g)), keys));
  const updated = joined.filter((j) => j.before !== undefined).length;
  return { ops: [...newCategories, ...book.ops, ...items], added: joined.length - updated, updated };
}
