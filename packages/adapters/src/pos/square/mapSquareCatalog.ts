// Square ListCatalog objects → MenuContent + external_mappings rows (specs/02 §2, §10.3, §11). Pure and deterministic:
// same objects + context → same output (so the menu content hash is stable). No clock, no network, no randomness.
// Merchant text is passed through unchanged; the sync use case screens it (02 §8) before publish.
// https://developer.squareup.com/reference/square/catalog-api/list-catalog
import type { MenuCategory, MenuContent, MenuItem, MenuModifierGroup } from "@maple/domain";
import type { CatalogMappingContext, CatalogMappingResult, ExternalMapping, MappingWarning, VariationTarget } from "../types.ts";
import type { CatalogIndex } from "./catalogIndex.ts";
import { compareOrdinal, compareText, indexCatalog, isPresentAt, versionOf } from "./catalogIndex.ts";
import { allergenWarning, dietaryTags, exclusionReason, itemDescription } from "./itemEligibility.ts";
import { mapItemModifierLists } from "./mapModifierLists.ts";
import { resolveTaxCategory } from "./mapTaxes.ts";
import { mapVariations } from "./mapVariations.ts";
import type { SqCatalogObject } from "./squareTypes.ts";

export const OTHER_CATEGORY_KEY = "sq:CAT:OTHER";
export const OTHER_CATEGORY_NAME = "Other";
const DEFAULT_MAX_QTY_PER_ORDER = 20;

interface CategoryChoice { readonly key: string; readonly name: string; readonly ordinal: number | null; readonly mapping: ExternalMapping | null }

interface Accumulator {
  readonly items: Array<{ item: Omit<MenuItem, "sort">; ordinal: number | null }>;
  readonly groups: Map<string, MenuModifierGroup>;
  readonly categories: Map<string, string>;
  readonly mappings: ExternalMapping[];
  readonly targets: VariationTarget[];
  readonly warnings: MappingWarning[];
}

function chooseCategory(item: SqCatalogObject & { id: string }, index: CatalogIndex, locationId: string, warnings: MappingWarning[]): CategoryChoice {
  const data = item.item_data ?? {};
  const refs = [...(data.categories ?? []), ...(data.category_id ? [{ id: data.category_id, ordinal: null }] : [])];
  for (const ref of refs) {
    const cat = ref.id ? index.categories.get(ref.id) : undefined;
    if (cat?.id && isPresentAt(cat, locationId) && cat.category_data?.name) {
      return { key: `sq:CAT:${cat.id}`, name: cat.category_data.name, ordinal: ref.ordinal ?? null, mapping: { entity: "CATEGORY", stableKey: `sq:CAT:${cat.id}`, externalId: cat.id, externalVersion: versionOf(cat) } };
    }
  }
  if (refs.length > 0) warnings.push({ code: "CATEGORY_MISSING", externalId: item.id, message: `Item's Square category is unavailable; listed under "${OTHER_CATEGORY_NAME}".` });
  return { key: OTHER_CATEGORY_KEY, name: OTHER_CATEGORY_NAME, ordinal: null, mapping: null };
}

function mapOneItem(item: SqCatalogObject & { id: string }, index: CatalogIndex, ctx: CatalogMappingContext, acc: Accumulator): void {
  const excluded = exclusionReason(item, ctx.locationId);
  if (excluded) { acc.warnings.push(excluded); return; }

  const variations = mapVariations(item, index.variationsByItem.get(item.id) ?? [], ctx.locationId);
  acc.warnings.push(...variations.warnings);
  if (variations.excluded) return;

  const modifierGroups = mapItemModifierLists(item, index, ctx.locationId);
  if (!modifierGroups.ok) { acc.warnings.push(modifierGroups.warning); return; }
  acc.warnings.push(...modifierGroups.warnings);

  const tax = resolveTaxCategory(item, index, ctx);
  acc.warnings.push(...tax.warnings);
  const category = chooseCategory(item, index, ctx.locationId, acc.warnings);
  const allergen = allergenWarning(item);
  if (allergen) acc.warnings.push(allergen);

  const groups = [...(variations.sizeGroup ? [variations.sizeGroup] : []), ...modifierGroups.groups];
  for (const g of groups) if (!acc.groups.has(g.stableKey)) acc.groups.set(g.stableKey, g);
  acc.categories.set(category.key, category.name);
  acc.mappings.push(
    { entity: "ITEM", stableKey: `sq:ITEM:${item.id}`, externalId: item.id, externalVersion: versionOf(item) },
    ...(category.mapping ? [category.mapping] : []),
    ...variations.mappings,
    ...modifierGroups.mappings,
    ...tax.mappings,
  );
  acc.targets.push(...variations.targets);
  acc.items.push({
    ordinal: category.ordinal,
    item: {
      stableKey: `sq:ITEM:${item.id}`,
      categoryKey: category.key,
      name: (item.item_data?.name ?? "").trim(),
      description: itemDescription(item),
      priceCents: variations.priceCents,
      taxCategory: tax.taxCategory,
      imageUrl: null,
      dietaryTags: dietaryTags(item),
      allergens: null, // Square has no allergen declaration we can trust as complete (see itemEligibility.ts)
      spiceLevel: null,
      maxQtyPerOrder: DEFAULT_MAX_QTY_PER_ORDER,
      groupKeys: groups.map((g) => g.stableKey),
    },
  });
}

function orderedCategories(categories: ReadonlyMap<string, string>): MenuCategory[] {
  return [...categories.entries()]
    .sort(([ka, na], [kb, nb]) => Number(ka === OTHER_CATEGORY_KEY) - Number(kb === OTHER_CATEGORY_KEY) || compareText(na, nb) || compareText(ka, kb))
    .map(([key, name], sort) => ({ key, name, sort, availableWindows: null }));
}

function dedupeMappings(rows: readonly ExternalMapping[]): ExternalMapping[] {
  const byKey = new Map<string, ExternalMapping>();
  for (const row of rows) {
    const key = `${row.entity}\u0000${row.externalId}`;
    if (!byKey.has(key)) byKey.set(key, row);
  }
  return [...byKey.values()].sort((a, b) => compareText(a.entity, b.entity) || compareText(a.externalId, b.externalId));
}

export function mapSquareCatalog(objects: readonly unknown[], ctx: CatalogMappingContext): CatalogMappingResult {
  const index = indexCatalog(objects);
  const acc: Accumulator = { items: [], groups: new Map(), categories: new Map(), mappings: [], targets: [], warnings: [] };
  const items = [...index.items].sort((a, b) => compareText(a.id ?? "", b.id ?? ""));
  for (const item of items) if (item.id) mapOneItem(item as SqCatalogObject & { id: string }, index, ctx, acc);

  const categories = orderedCategories(acc.categories);
  const categorySort = new Map(categories.map((c) => [c.key, c.sort]));
  const menuItems: MenuItem[] = acc.items
    .sort((a, b) => (categorySort.get(a.item.categoryKey) ?? 0) - (categorySort.get(b.item.categoryKey) ?? 0) || compareOrdinal(a.ordinal, b.ordinal) || compareText(a.item.name, b.item.name) || compareText(a.item.stableKey, b.item.stableKey))
    .map(({ item }, sort) => ({ ...item, sort }));
  const content: MenuContent = {
    categories,
    items: menuItems,
    groups: [...acc.groups.values()].sort((a, b) => compareText(a.stableKey, b.stableKey)),
  };
  return { content, mappings: dedupeMappings(acc.mappings), variationTargets: acc.targets, warnings: acc.warnings };
}
