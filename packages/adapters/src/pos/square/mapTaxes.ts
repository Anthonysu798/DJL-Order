// Square taxes → our tax category (specs/02 §9). The mapping table is data supplied by the caller (merchant/admin
// configured). No tax, an unmapped tax or taxes mapping to different categories → null = NO_TAX_CATEGORY, so the
// item is not orderable until someone maps it (fail closed, 02 §1.6). We never infer a category from a rate.
import type { ItemTaxCategory } from "@maple/domain";
import type { CatalogMappingContext, ExternalMapping, MappingWarning } from "../types.ts";
import type { CatalogIndex } from "./catalogIndex.ts";
import { isPresentAt, versionOf } from "./catalogIndex.ts";
import type { SqCatalogObject } from "./squareTypes.ts";

export interface TaxResolution {
  readonly taxCategory: ItemTaxCategory | null;
  readonly mappings: readonly ExternalMapping[];
  readonly warnings: readonly MappingWarning[];
}

export function resolveTaxCategory(item: SqCatalogObject & { id: string }, index: CatalogIndex, ctx: CatalogMappingContext): TaxResolution {
  const override = ctx.itemTaxOverrides?.[item.id];
  if (override) return { taxCategory: override, mappings: [], warnings: [] };

  const taxes = (item.item_data?.tax_ids ?? [])
    .map((id) => index.taxes.get(id))
    .filter((t): t is SqCatalogObject & { id: string } => t !== undefined && t.tax_data?.enabled !== false && isPresentAt(t, ctx.locationId));
  const mappings = taxes.map((t): ExternalMapping => ({ entity: "TAX", stableKey: `sq:TAX:${t.id}`, externalId: t.id, externalVersion: versionOf(t) }));

  if (item.item_data?.is_taxable === false || taxes.length === 0) {
    if (ctx.untaxedCategory) return { taxCategory: ctx.untaxedCategory, mappings, warnings: [] };
    return { taxCategory: null, mappings, warnings: [{ code: "NO_TAX", externalId: item.id, message: "No tax applies in Square; choose a tax category in DJL Order before this item can be ordered." }] };
  }
  const unmapped = taxes.filter((t) => ctx.taxMapping[t.id] === undefined);
  if (unmapped.length > 0) {
    return { taxCategory: null, mappings, warnings: unmapped.map((t) => ({ code: "TAX_UNMAPPED", externalId: t.id, message: "Square tax is not mapped to a DJL Order tax category." })) };
  }
  const categories = new Set(taxes.map((t) => ctx.taxMapping[t.id]));
  if (categories.size > 1) {
    return { taxCategory: null, mappings, warnings: [{ code: "TAX_CONFLICT", externalId: item.id, message: "Item's Square taxes map to different DJL Order tax categories." }] };
  }
  const [category] = [...categories];
  return { taxCategory: category ?? null, mappings, warnings: [] };
}
