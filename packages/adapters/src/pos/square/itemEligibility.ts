// Which Square items may appear on DJL Order at the bound location, and the item-level facts we import as declared.
// specs/02 §10.3: items not enabled at the location or not sold online are excluded. Square's 2026-12-16 CatalogItem
// has no `available_online` flag any more (only read-only `channels`); we honour the legacy flag when present and
// otherwise rely on location presence, `is_archived`, and per-modifier `hidden_online`.
// https://github.com/square/square-nodejs-sdk/blob/master/src/api/types/CatalogItem.ts
import type { DietaryTag } from "@maple/domain";
import type { MappingWarning } from "../types.ts";
import { isPresentAt } from "./catalogIndex.ts";
import type { SqCatalogObject } from "./squareTypes.ts";

const SELLABLE_PRODUCT_TYPES = new Set(["REGULAR", "FOOD_AND_BEV"]);

/** Returns the exclusion warning, or null when the item is eligible. */
export function exclusionReason(item: SqCatalogObject & { id: string }, locationId: string): MappingWarning | null {
  const data = item.item_data ?? {};
  const excluded = (code: string, message: string): MappingWarning => ({ code, externalId: item.id, message });
  if (!isPresentAt(item, locationId)) return excluded("ITEM_NOT_AT_LOCATION", "Item is not enabled at the bound Square location; excluded.");
  if (data.is_archived === true) return excluded("ITEM_ARCHIVED", "Item is archived in Square; excluded.");
  if (data.available_online === false) return excluded("ITEM_NOT_AVAILABLE_ONLINE", "Item is not available online in Square; excluded.");
  if (data.product_type !== undefined && !SELLABLE_PRODUCT_TYPES.has(data.product_type)) {
    return excluded("UNSUPPORTED_PRODUCT_TYPE", `Square product type ${data.product_type} cannot be sold on DJL Order; excluded.`);
  }
  // 02 §7 RESTRICTED_ITEM: alcohol is not sold on DJL Order in v1. Excluded here so one drink does not block the whole menu.
  if (data.is_alcoholic === true) return excluded("RESTRICTED_ITEM", "Alcoholic item; not sold on DJL Order; excluded.");
  if (!data.name || data.name.trim() === "") return excluded("ITEM_NAME_MISSING", "Item has no name; excluded.");
  return null;
}

// Square standard dietary preferences → our merchant-declared tags (02 §6). NUT_FREE is not mapped: our tag is a
// kitchen-level claim (NUT_FREE_KITCHEN_CLAIM) that Square's item-level preference does not make.
const DIETARY: Readonly<Record<string, DietaryTag>> = {
  VEGAN: "VEGAN",
  VEGETARIAN: "VEGETARIAN",
  HALAL: "HALAL",
  KOSHER: "KOSHER",
  DAIRY_FREE: "DAIRY_FREE",
  GLUTEN_FREE: "GLUTEN_FREE_INGREDIENTS",
};

export function dietaryTags(item: SqCatalogObject): DietaryTag[] {
  const tags = new Set<DietaryTag>();
  for (const pref of item.item_data?.food_and_beverage_details?.dietary_preferences ?? []) {
    const tag = pref.type === "STANDARD" && pref.standard_name ? DIETARY[pref.standard_name] : undefined;
    if (tag) tags.add(tag);
  }
  return [...tags].sort();
}

/**
 * Allergens stay null (UNKNOWN, 02 §6). Square's food_and_beverage_details.ingredients lists some standard allergens,
 * but it is not a complete declaration, and [] would wrongly mean "declared none". Warn so the owner can declare them.
 */
export function allergenWarning(item: SqCatalogObject & { id: string }): MappingWarning | null {
  const ingredients = item.item_data?.food_and_beverage_details?.ingredients ?? [];
  if (ingredients.length === 0) return null;
  return { code: "ALLERGENS_NOT_IMPORTED", externalId: item.id, message: "Square ingredients are not imported as allergens; declare allergens in DJL Order." };
}

export function itemDescription(item: SqCatalogObject): string | null {
  const text = item.item_data?.description_plaintext ?? item.item_data?.description ?? null;
  return text && text.trim() !== "" ? text.trim() : null;
}
