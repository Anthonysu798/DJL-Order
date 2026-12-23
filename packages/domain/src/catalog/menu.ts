// The menu as a pure value (specs/02 §2, 01 §3). Used by validation, publish hashing, POS mapping and reads.
// Ids are omitted on purpose: a version's content is defined by stable keys, so the same menu hashes the same.
import type { MenuTaxCategory } from "../tax/index.ts";

export type ItemTaxCategory = MenuTaxCategory | "ALCOHOL" | "CANNABIS" | "TOBACCO";

export const ALLERGENS = ["PEANUTS", "TREE_NUTS", "MILK", "EGGS", "FISH", "CRUSTACEANS", "SHELLFISH", "SESAME", "SOY", "WHEAT_GLUTEN", "MUSTARD", "SULPHITES"] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const DIETARY_TAGS = ["VEGAN", "VEGETARIAN", "HALAL", "KOSHER", "GLUTEN_FREE_INGREDIENTS", "DAIRY_FREE", "NUT_FREE_KITCHEN_CLAIM"] as const;
export type DietaryTag = (typeof DIETARY_TAGS)[number];

/** Store-local service window, ISO weekdays 1=Mon … 7=Sun, "HH:MM" 24h. `to < from` crosses midnight. */
export interface ServiceWindow { readonly days: readonly number[]; readonly from: string; readonly to: string }

/** Names the restaurant typed in other languages (07 §8). Never machine-made. Absent = not stated by this source (a POS). */
export const MENU_LOCALES = ["en-CA", "fr-CA", "zh-Hans", "zh-Hant"] as const;
export type MenuLocale = (typeof MENU_LOCALES)[number];
export type NameTranslations = Readonly<Partial<Record<MenuLocale, string>>>;
interface Named { readonly name: string; readonly nameI18n?: NameTranslations | undefined }

export interface MenuOption extends Named {
  readonly stableKey: string;
  readonly priceDeltaCents: number;
  readonly isDefault: boolean;
  readonly allergens: readonly Allergen[] | null;
  readonly nestedGroupKey: string | null;
  readonly sort: number;
}

export interface MenuModifierGroup extends Named {
  readonly stableKey: string;
  readonly minSelect: number;
  readonly maxSelect: number;
  readonly maxQtyPerOption: number;
  readonly options: readonly MenuOption[];
}

export interface MenuItem extends Named {
  readonly stableKey: string;
  readonly categoryKey: string;
  readonly description: string | null;
  /** null = missing (validation error NO_PRICE). */
  readonly priceCents: number | null;
  /** null = missing (validation error NO_TAX_CATEGORY). */
  readonly taxCategory: ItemTaxCategory | null;
  readonly imageUrl: string | null;
  readonly dietaryTags: readonly DietaryTag[];
  /** null = UNKNOWN (never "none"); [] = declared none of the priority allergens. */
  readonly allergens: readonly Allergen[] | null;
  readonly spiceLevel: number | null;
  readonly maxQtyPerOrder: number;
  readonly groupKeys: readonly string[];
  readonly sort: number;
}

export interface MenuCategory extends Named {
  readonly key: string;
  readonly sort: number;
  readonly availableWindows: readonly ServiceWindow[] | null;
}

export interface MenuContent {
  readonly categories: readonly MenuCategory[];
  readonly items: readonly MenuItem[];
  readonly groups: readonly MenuModifierGroup[];
}
