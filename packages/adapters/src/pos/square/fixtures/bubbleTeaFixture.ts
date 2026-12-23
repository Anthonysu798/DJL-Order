// SYNTHETIC test/dev fixture: a small bubble-tea menu in Square ListCatalog shape (see the JSON's _synthetic note).
// Covers sizes, sugar/ice levels, toppings with quantities, an item absent at the bound location, variable pricing,
// taxed BEVERAGE / PREPARED_FOOD items, an unmapped tax, a deleted item, unsupported modifier shapes and alcohol.
import type { MenuTaxCategory } from "@maple/domain";
import raw from "./bubbleTeaCatalog.synthetic.json" with { type: "json" };

export const SYNTHETIC_SQUARE_LOCATION_ID: string = raw.location_id;
export const SYNTHETIC_SQUARE_OTHER_LOCATION_ID: string = raw.other_location_id;
export const SYNTHETIC_SQUARE_CATALOG: readonly unknown[] = raw.objects;
export const SYNTHETIC_SQUARE_TAX_MAPPING: Readonly<Record<string, MenuTaxCategory>> = {
  SYNTH_TAX_HST_DRINK: "BEVERAGE",
  SYNTH_TAX_HST_FOOD: "PREPARED_FOOD",
};
