// Indexes a flat ListCatalog result by type and id, dropping deleted objects and objects missing at the bound
// location. Location semantics (CatalogObject): present_at_all_locations defaults to true; when true the object is
// present except at absent_at_location_ids; when false it is present only at present_at_location_ids.
// https://developer.squareup.com/reference/square/objects/CatalogObject
import type { SqCatalogObject, SqMoney } from "./squareTypes.ts";

export interface CatalogIndex {
  readonly items: readonly SqCatalogObject[];
  readonly categories: ReadonlyMap<string, SqCatalogObject>;
  readonly taxes: ReadonlyMap<string, SqCatalogObject>;
  readonly modifierLists: ReadonlyMap<string, SqCatalogObject>;
  /** Variations per item id, from nested item_data.variations and top-level ITEM_VARIATION objects (deduped by id). */
  readonly variationsByItem: ReadonlyMap<string, readonly SqCatalogObject[]>;
  /** Ids seen anywhere (including deleted / other-location objects), to tell "missing" from "not here". */
  readonly knownIds: ReadonlySet<string>;
}

export function isPresentAt(obj: SqCatalogObject, locationId: string): boolean {
  if (obj.present_at_all_locations === false) return (obj.present_at_location_ids ?? []).includes(locationId);
  return !(obj.absent_at_location_ids ?? []).includes(locationId);
}

export function isLive(obj: SqCatalogObject): obj is SqCatalogObject & { id: string } {
  return obj.is_deleted !== true && typeof obj.id === "string" && obj.id.length > 0;
}

function asObject(value: unknown): SqCatalogObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as SqCatalogObject) : null;
}

function addVariation(byItem: Map<string, SqCatalogObject[]>, seen: Set<string>, variation: SqCatalogObject, itemId: string): void {
  if (!isLive(variation) || seen.has(variation.id)) return;
  seen.add(variation.id);
  const list = byItem.get(itemId) ?? [];
  list.push(variation);
  byItem.set(itemId, list);
}

export function indexCatalog(objects: readonly unknown[]): CatalogIndex {
  const items: SqCatalogObject[] = [];
  const categories = new Map<string, SqCatalogObject>();
  const taxes = new Map<string, SqCatalogObject>();
  const modifierLists = new Map<string, SqCatalogObject>();
  const variationsByItem = new Map<string, SqCatalogObject[]>();
  const seenItems = new Set<string>();
  const seenVariations = new Set<string>();
  const knownIds = new Set<string>();
  const looseVariations: SqCatalogObject[] = [];

  for (const raw of objects) {
    const obj = asObject(raw);
    if (!obj || typeof obj.id !== "string") continue;
    knownIds.add(obj.id);
    if (!isLive(obj)) continue;
    switch (obj.type) {
      case "ITEM":
        if (seenItems.has(obj.id)) break; // a page read twice: one dish, the first copy (RT-210)
        seenItems.add(obj.id);
        items.push(obj);
        for (const v of obj.item_data?.variations ?? []) addVariation(variationsByItem, seenVariations, v, obj.id);
        break;
      case "ITEM_VARIATION": looseVariations.push(obj); break;
      case "CATEGORY": categories.set(obj.id, obj); break;
      case "TAX": taxes.set(obj.id, obj); break;
      case "MODIFIER_LIST": modifierLists.set(obj.id, obj); break;
      default: break;
    }
  }
  for (const v of looseVariations) {
    const itemId = v.item_variation_data?.item_id;
    if (itemId) addVariation(variationsByItem, seenVariations, v, itemId);
  }
  return { items, categories, taxes, modifierLists, variationsByItem, knownIds };
}

export type CentsResult = { readonly ok: true; readonly cents: number } | { readonly ok: false; readonly reason: "MISSING" | "CURRENCY_MISMATCH" };

/** Square money → CAD integer cents. Never parses floats; rejects non-integers and non-CAD. */
export function cadCents(money: SqMoney | undefined): CentsResult {
  if (!money || money.amount === undefined || money.amount === null) return { ok: false, reason: "MISSING" };
  if (money.currency !== "CAD") return { ok: false, reason: "CURRENCY_MISMATCH" };
  if (!Number.isSafeInteger(money.amount) || money.amount < 0) return { ok: false, reason: "MISSING" };
  return { ok: true, cents: money.amount };
}

export function versionOf(obj: SqCatalogObject): string | null {
  return typeof obj.version === "number" ? String(obj.version) : null;
}

/** Deterministic text ordering (code units, not locale) so the same catalog always hashes the same. */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareOrdinal(a: number | null | undefined, b: number | null | undefined): number {
  const x = typeof a === "number" ? a : Number.MAX_SAFE_INTEGER;
  const y = typeof b === "number" ? b : Number.MAX_SAFE_INTEGER;
  return x < y ? -1 : x > y ? 1 : 0;
}
