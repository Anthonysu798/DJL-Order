// Item variations → item price + required "Size" group (specs/02 §2, §10.3).
// One priced variation: item price = that variation. Several: item price = cheapest, required group (min 1, max 1)
// whose options carry the delta to the cheapest. Variable or missing price → null so validation blocks (NO_PRICE).
// https://developer.squareup.com/reference/square/objects/CatalogItemVariation (pricing_type, location_overrides)
import type { MenuModifierGroup, MenuOption } from "@maple/domain";
import type { ExternalMapping, MappingWarning, VariationTarget } from "../types.ts";
import { cadCents, compareOrdinal, compareText, isPresentAt, versionOf } from "./catalogIndex.ts";
import type { SqCatalogObject } from "./squareTypes.ts";

export interface VariationMapping {
  readonly excluded: boolean;
  readonly priceCents: number | null;
  readonly sizeGroup: MenuModifierGroup | null;
  readonly targets: readonly VariationTarget[];
  readonly mappings: readonly ExternalMapping[];
  readonly warnings: readonly MappingWarning[];
}

interface PricedVariation { readonly obj: SqCatalogObject & { id: string }; readonly cents: number }

export const VARIATION_KEY = "sq:VAR:";
export const SIZE_GROUP_NAME = "Size";

/** Location override wins over the base price and pricing type. */
function variationCents(v: SqCatalogObject, locationId: string): ReturnType<typeof cadCents> {
  const data = v.item_variation_data ?? {};
  const override = (data.location_overrides ?? []).find((o) => o.location_id === locationId);
  const pricingType = override?.pricing_type ?? data.pricing_type ?? "FIXED_PRICING";
  if (pricingType === "VARIABLE_PRICING") return { ok: false, reason: "MISSING" };
  return cadCents(override?.price_money ?? data.price_money);
}

function byOrdinal(a: SqCatalogObject, b: SqCatalogObject): number {
  const x = a.item_variation_data ?? {};
  const y = b.item_variation_data ?? {};
  return compareOrdinal(x.ordinal, y.ordinal) || compareText(x.name ?? "", y.name ?? "") || compareText(a.id ?? "", b.id ?? "");
}

function sizeGroup(itemId: string, priced: readonly PricedVariation[]): { group: MenuModifierGroup; base: number } {
  const base = Math.min(...priced.map((p) => p.cents));
  const options: MenuOption[] = priced.map((p, index) => ({
    stableKey: `${VARIATION_KEY}${p.obj.id}`,
    name: p.obj.item_variation_data?.name ?? "Regular",
    priceDeltaCents: p.cents - base,
    // No default size: an agent must ask (REQUIRED_OPTIONS_MISSING) instead of silently picking one.
    isDefault: false,
    allergens: null,
    nestedGroupKey: null,
    sort: index,
  }));
  return { group: { stableKey: `sq:SIZE:${itemId}`, name: SIZE_GROUP_NAME, minSelect: 1, maxSelect: 1, maxQtyPerOption: 1, options }, base };
}

export function mapVariations(item: SqCatalogObject & { id: string }, variations: readonly SqCatalogObject[], locationId: string): VariationMapping {
  const itemKey = `sq:ITEM:${item.id}`;
  const warnings: MappingWarning[] = [];
  const usable = variations
    .filter((v): v is SqCatalogObject & { id: string } => typeof v.id === "string" && isPresentAt(v, locationId) && v.item_variation_data?.sellable !== false)
    .slice()
    .sort(byOrdinal);
  if (usable.length === 0) {
    warnings.push({ code: "NO_VARIATIONS", externalId: item.id, message: "Item has no sellable variation at this location; excluded." });
    return { excluded: true, priceCents: null, sizeGroup: null, targets: [], mappings: [], warnings };
  }
  const priced: PricedVariation[] = [];
  for (const v of usable) {
    const r = variationCents(v, locationId);
    if (r.ok) priced.push({ obj: v, cents: r.cents });
    else warnings.push({ code: r.reason === "CURRENCY_MISMATCH" ? "CURRENCY_MISMATCH" : "VARIABLE_PRICE", externalId: v.id, message: r.reason === "CURRENCY_MISMATCH" ? "Variation price is not in CAD." : "Variation has variable or missing price; set a fixed price in Square." });
  }
  if (priced.length >= 2) {
    const { group, base } = sizeGroup(item.id, priced);
    const mappings: ExternalMapping[] = [
      { entity: "MODIFIER_GROUP", stableKey: group.stableKey, externalId: item.id, externalVersion: versionOf(item) },
      ...priced.map((p): ExternalMapping => ({ entity: "MODIFIER_OPTION", stableKey: `${VARIATION_KEY}${p.obj.id}`, externalId: p.obj.id, externalVersion: versionOf(p.obj) })),
    ];
    const targets = priced.map((p): VariationTarget => ({ itemStableKey: itemKey, optionStableKey: `${VARIATION_KEY}${p.obj.id}`, externalVariationId: p.obj.id }));
    return { excluded: false, priceCents: base, sizeGroup: group, targets, mappings, warnings };
  }
  // One priced variation, or none: no size group. With none, the first variation is the target and price is null.
  const chosen = priced[0];
  const target = chosen?.obj ?? usable[0];
  const targets: VariationTarget[] = target ? [{ itemStableKey: itemKey, optionStableKey: null, externalVariationId: target.id }] : [];
  return { excluded: false, priceCents: chosen ? chosen.cents : null, sizeGroup: null, targets, mappings: [], warnings };
}
