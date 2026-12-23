// Raw Square JSON shapes (snake_case wire format), only the fields we read. Everything is optional because the
// payload is untrusted provider data. Field list checked against the official SDK types for Square-Version 2026-12-16:
//   https://github.com/square/square-nodejs-sdk/tree/master/src/api/types (CatalogItem, CatalogItemVariation,
//   CatalogModifier, CatalogModifierList, CatalogItemModifierListInfo, CatalogTax, CatalogObjectCategory, Order)
//   https://developer.squareup.com/reference/square/objects/CatalogItemModifierListInfo

export interface SqMoney { readonly amount?: number; readonly currency?: string }

export interface SqCategoryRef { readonly id?: string; readonly ordinal?: number | null }

export interface SqVariationLocationOverride {
  readonly location_id?: string;
  readonly price_money?: SqMoney;
  readonly pricing_type?: "FIXED_PRICING" | "VARIABLE_PRICING";
  readonly sold_out?: boolean;
}

export interface SqVariationData {
  readonly item_id?: string;
  readonly name?: string;
  readonly ordinal?: number;
  readonly pricing_type?: "FIXED_PRICING" | "VARIABLE_PRICING";
  readonly price_money?: SqMoney;
  readonly location_overrides?: readonly SqVariationLocationOverride[];
  readonly sellable?: boolean | null;
}

export interface SqModifierOverride {
  readonly modifier_id?: string;
  readonly on_by_default?: boolean | null;
  readonly on_by_default_override?: "YES" | "NO" | "NOT_SET";
  readonly hidden_online_override?: "YES" | "NO" | "NOT_SET";
}

export interface SqModifierListInfo {
  readonly modifier_list_id?: string;
  readonly modifier_overrides?: readonly SqModifierOverride[];
  readonly min_selected_modifiers?: number | null;
  readonly max_selected_modifiers?: number | null;
  readonly enabled?: boolean | null;
  readonly ordinal?: number | null;
  readonly allow_quantities?: "YES" | "NO" | "NOT_SET";
}

export interface SqFoodAndBev {
  readonly dietary_preferences?: ReadonlyArray<{ type?: string; standard_name?: string; custom_name?: string | null }>;
  readonly ingredients?: ReadonlyArray<{ type?: string; standard_name?: string; custom_name?: string | null }>;
}

export interface SqItemData {
  readonly name?: string;
  /** Deprecated by Square in favour of description_html / description_plaintext. */
  readonly description?: string | null;
  readonly description_plaintext?: string;
  /** Deprecated since 2023-12-13; `categories` replaces it. */
  readonly category_id?: string | null;
  readonly categories?: readonly SqCategoryRef[];
  readonly tax_ids?: readonly string[];
  readonly is_taxable?: boolean | null;
  readonly modifier_list_info?: readonly SqModifierListInfo[];
  readonly variations?: readonly SqCatalogObject[];
  readonly product_type?: string;
  readonly is_archived?: boolean | null;
  readonly is_alcoholic?: boolean | null;
  /** Legacy field, absent from the 2026-12-16 CatalogItem schema; honoured when an older payload still carries it. */
  readonly available_online?: boolean | null;
  readonly food_and_beverage_details?: SqFoodAndBev;
}

export interface SqModifierLocationOverride { readonly location_id?: string; readonly price_money?: SqMoney; readonly sold_out?: boolean }

export interface SqModifierData {
  readonly name?: string;
  readonly price_money?: SqMoney;
  readonly on_by_default?: boolean | null;
  readonly ordinal?: number | null;
  readonly modifier_list_id?: string;
  readonly location_overrides?: readonly SqModifierLocationOverride[];
  readonly hidden_online?: boolean | null;
  readonly child_modifier_list_ids?: readonly string[] | null;
}

export interface SqModifierListData {
  readonly name?: string;
  readonly ordinal?: number;
  /** Deprecated: SINGLE | MULTIPLE. Used only when min/max are unset. */
  readonly selection_type?: "SINGLE" | "MULTIPLE";
  readonly modifiers?: readonly SqCatalogObject[];
  readonly min_selected_modifiers?: number | null;
  readonly max_selected_modifiers?: number | null;
  readonly allow_quantities?: boolean | null;
  readonly modifier_type?: "LIST" | "TEXT";
}

export interface SqTaxData { readonly name?: string; readonly percentage?: string; readonly enabled?: boolean | null }

export interface SqCategoryData { readonly name?: string }

export interface SqCatalogObject {
  readonly type?: string;
  readonly id?: string;
  readonly version?: number;
  readonly is_deleted?: boolean;
  readonly present_at_all_locations?: boolean;
  readonly present_at_location_ids?: readonly string[];
  readonly absent_at_location_ids?: readonly string[];
  readonly item_data?: SqItemData;
  readonly item_variation_data?: SqVariationData;
  readonly modifier_list_data?: SqModifierListData;
  readonly modifier_data?: SqModifierData;
  readonly tax_data?: SqTaxData;
  readonly category_data?: SqCategoryData;
}

export interface SqFulfillment {
  readonly uid?: string;
  readonly type?: string;
  readonly state?: string;
}

export interface SqOrder {
  readonly id?: string;
  readonly location_id?: string;
  readonly reference_id?: string | null;
  readonly state?: string;
  readonly version?: number;
  readonly metadata?: Readonly<Record<string, string | null>> | null;
  readonly fulfillments?: readonly SqFulfillment[];
  readonly tenders?: readonly unknown[];
  readonly total_money?: SqMoney;
  readonly line_items?: ReadonlyArray<{
    readonly variation_total_price_money?: SqMoney;
    readonly modifiers?: ReadonlyArray<{ readonly total_price_money?: SqMoney }>;
  }>;
}
