// Wire draft operations → domain MenuOps. New entities get their stable keys here (domain has no randomness), and
// `tmp:` references inside the same patch are resolved to those keys (contracts/catalog/draft.ts TempKey).
import { AppError, type DraftOperation } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import type { MenuContent, MenuModifierGroup, MenuOp, NameTranslations } from "@maple/domain";
import { newStableKey } from "./menuHash.ts";

type Op<K extends DraftOperation["op"]> = Extract<DraftOperation, { op: K }>;

class KeyBook {
  private readonly temp = new Map<string, string>();
  readonly taken: Set<string>;
  private readonly now: Date;

  constructor(taken: Set<string>, now: Date) {
    this.taken = taken;
    this.now = now;
  }

  assign(tempKey: string | undefined, make: () => string): string {
    if (tempKey !== undefined && this.temp.has(tempKey)) {
      throw new AppError("VALIDATION_FAILED", "A temp_key is used for two new entries", { temp_key: tempKey });
    }
    const key = make();
    if (tempKey !== undefined) this.temp.set(tempKey, key);
    return key;
  }

  slugKey(tempKey: string | undefined, name: string): string {
    return this.assign(tempKey, () => newStableKey(name, this.taken));
  }

  /** Category keys are row ids (menu_categories has no stable key column). */
  categoryKey(tempKey: string | undefined): string {
    return this.assign(tempKey, () => uuidv7(this.now.getTime()));
  }

  resolve(ref: string): string {
    if (!ref.startsWith("tmp:")) return ref;
    const key = this.temp.get(ref);
    if (key === undefined) throw new AppError("VALIDATION_FAILED", "Unknown temp_key; define the new entry earlier in the patch", { temp_key: ref });
    return key;
  }
}

export function allKeys(content: MenuContent): Set<string> {
  const keys = new Set<string>();
  for (const i of content.items) keys.add(i.stableKey);
  for (const g of content.groups) {
    keys.add(g.stableKey);
    for (const o of g.options) keys.add(o.stableKey);
  }
  return keys;
}

/** Keys for new entries are assigned in a first pass so later ops may refer to entries created after them. */
function assignNewKeys(ops: readonly DraftOperation[], book: KeyBook): Map<DraftOperation, string> {
  const assigned = new Map<DraftOperation, string>();
  for (const op of ops) {
    if (op.op === "upsert_category" && op.category.key === undefined) assigned.set(op, book.categoryKey(op.category.temp_key));
    if (op.op === "upsert_item" && op.item.stable_key === undefined) assigned.set(op, book.slugKey(op.item.temp_key, op.item.name));
    if (op.op === "upsert_group" && op.group.stable_key === undefined) assigned.set(op, book.slugKey(op.group.temp_key, op.group.name));
  }
  return assigned;
}

const named = (w: { readonly name: string; readonly name_i18n?: NameTranslations | undefined }) => ({ name: w.name, nameI18n: w.name_i18n });

function itemOp(op: Op<"upsert_item">, newKey: string | undefined, book: KeyBook): MenuOp {
  const w = op.item;
  return {
    op: "upsert_item", isNew: newKey !== undefined,
    item: {
      stableKey: newKey ?? book.resolve(w.stable_key ?? ""), categoryKey: book.resolve(w.category_key), ...named(w), description: w.description,
      priceCents: w.price_cents, taxCategory: w.tax_category, imageUrl: w.image_url, dietaryTags: w.dietary_tags, allergens: w.allergens,
      spiceLevel: w.spice_level, maxQtyPerOrder: w.max_qty_per_order, groupKeys: [...new Set(w.group_keys.map((k) => book.resolve(k)))],
      ...(w.sort === undefined ? {} : { sort: w.sort }),
    },
  };
}

function groupOp(op: Op<"upsert_group">, newKey: string | undefined, book: KeyBook): MenuOp {
  const w = op.group;
  const group: MenuModifierGroup = {
    stableKey: newKey ?? w.stable_key ?? "", ...named(w), minSelect: w.min_select, maxSelect: w.max_select, maxQtyPerOption: w.max_qty_per_option,
    options: w.options.map((o, sort) => ({
      stableKey: o.stable_key ?? newStableKey(o.name, book.taken), ...named(o), priceDeltaCents: o.price_delta_cents, isDefault: o.is_default,
      allergens: o.allergens, nestedGroupKey: o.nested_group_key === null ? null : book.resolve(o.nested_group_key), sort,
    })),
  };
  return { op: "upsert_group", isNew: newKey !== undefined, group };
}

function toDomain(op: DraftOperation, newKey: string | undefined, book: KeyBook): MenuOp {
  switch (op.op) {
    case "upsert_category": {
      const c = op.category;
      const category = { key: newKey ?? c.key ?? "", ...named(c), availableWindows: c.available_windows, ...(c.sort === undefined ? {} : { sort: c.sort }) };
      return { op: "upsert_category", isNew: newKey !== undefined, category };
    }
    case "upsert_item": return itemOp(op, newKey, book);
    case "archive_item": return { op: "archive_item", stableKey: book.resolve(op.stable_key) };
    case "upsert_group": return groupOp(op, newKey, book);
    case "reorder": {
      const keys = op.keys.map((k) => book.resolve(k));
      return op.target === "categories"
        ? { op: "reorder", target: "categories", keys }
        : { op: "reorder", target: "items", categoryKey: book.resolve(op.category_key ?? ""), keys };
    }
  }
}

export function opsFromWire(ops: readonly DraftOperation[], current: MenuContent, now: Date): MenuOp[] {
  const book = new KeyBook(allKeys(current), now);
  const assigned = assignNewKeys(ops, book);
  return ops.map((op) => toDomain(op, assigned.get(op), book));
}
