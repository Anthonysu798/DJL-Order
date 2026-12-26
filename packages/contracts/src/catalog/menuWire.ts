// Menu content on the wire (specs/02 §2, §6; 01 §3 catalog tables). snake_case, integer cents, strict objects.
// Mirrors domain MenuContent; contracts may not import domain, so the vocabularies are repeated here (02 §6).
import { z } from "zod";
import { LocaleCode } from "../locale/index.ts";
import { MenuImagePath } from "./menuImage.ts";

export const ALLERGEN_VALUES = ["PEANUTS", "TREE_NUTS", "MILK", "EGGS", "FISH", "CRUSTACEANS", "SHELLFISH", "SESAME", "SOY", "WHEAT_GLUTEN", "MUSTARD", "SULPHITES"] as const;
export const DIETARY_TAG_VALUES = ["VEGAN", "VEGETARIAN", "HALAL", "KOSHER", "GLUTEN_FREE_INGREDIENTS", "DAIRY_FREE", "NUT_FREE_KITCHEN_CLAIM"] as const;
export const ITEM_TAX_CATEGORY_VALUES = ["PREPARED_FOOD", "BEVERAGE", "ZERO_RATED_GROCERY", "EXEMPT", "ALCOHOL", "CANNABIS", "TOBACCO"] as const;

export const AllergenWire = z.enum(ALLERGEN_VALUES);
export const DietaryTagWire = z.enum(DIETARY_TAG_VALUES);
export const ItemTaxCategoryWire = z.enum(ITEM_TAX_CATEGORY_VALUES);

/** Stable keys: POS ids (`sq:ITEM:<id>`), generated slugs (`brown-sugar-boba-7f3a`) or category row ids (uuid). */
export const StableKey = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9:_.-]{0,99}$/);
const Hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Sort = z.number().int().min(0).max(32_767); // smallint columns
const Name = z.string().min(1).max(120); // 02 §8 caps (01 DDL)
/** The restaurant's own translations of a name (07 §8). In an edit: left out = unchanged, `{}` = none. */
export const NameI18nWire = z.partialRecord(LocaleCode, Name);
const Description = z.string().max(600);
// Wider than the publish rule (02 §7: $0–$1,000, options −$50…+$100) so validation can report field-level errors.
const PriceCents = z.number().int().min(-1_000_000).max(10_000_000);
const HttpsUrl = z.url({ protocol: /^https$/ }).max(2_048);
/** A photo from a POS or a spreadsheet is an https address; one uploaded here is a path of ours (CAT-016). */
const ImageUrl = z.union([MenuImagePath, HttpsUrl]);
const allergens = z.array(AllergenWire).max(ALLERGEN_VALUES.length).nullable(); // null = UNKNOWN, [] = none (02 §6)

export const ServiceWindowWire = z.strictObject({
  days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  from: Hhmm,
  to: Hhmm,
});

export const MenuCategoryWire = z.strictObject({
  key: StableKey, name: Name, name_i18n: NameI18nWire.optional(), sort: Sort, available_windows: z.array(ServiceWindowWire).max(14).nullable(),
});

export const MenuOptionWire = z.strictObject({
  stable_key: StableKey, name: Name, name_i18n: NameI18nWire.optional(), price_delta_cents: PriceCents, is_default: z.boolean(),
  allergens, nested_group_key: StableKey.nullable(), sort: Sort,
});

export const MenuGroupWire = z.strictObject({
  stable_key: StableKey, name: Name, name_i18n: NameI18nWire.optional(),
  min_select: z.number().int().min(0).max(50), max_select: z.number().int().min(0).max(50),
  max_qty_per_option: z.number().int().min(1).max(10),
  options: z.array(MenuOptionWire).max(50),
});

export const MenuItemWire = z.strictObject({
  stable_key: StableKey, category_key: StableKey, name: Name, name_i18n: NameI18nWire.optional(), description: Description.nullable(),
  price_cents: PriceCents.nullable(), tax_category: ItemTaxCategoryWire.nullable(), image_url: ImageUrl.nullable(),
  dietary_tags: z.array(DietaryTagWire).max(DIETARY_TAG_VALUES.length), allergens,
  spice_level: z.number().int().min(0).max(3).nullable(), max_qty_per_order: z.number().int().min(1).max(99),
  group_keys: z.array(StableKey).max(20), sort: Sort,
});

export const MenuWire = z.strictObject({
  categories: z.array(MenuCategoryWire).max(100),
  items: z.array(MenuItemWire).max(1_000),
  groups: z.array(MenuGroupWire).max(200),
});

export type NameI18nWire = z.infer<typeof NameI18nWire>;
export type ServiceWindowWire = z.infer<typeof ServiceWindowWire>;
export type MenuCategoryWire = z.infer<typeof MenuCategoryWire>;
export type MenuOptionWire = z.infer<typeof MenuOptionWire>;
export type MenuGroupWire = z.infer<typeof MenuGroupWire>;
export type MenuItemWire = z.infer<typeof MenuItemWire>;
export type MenuWire = z.infer<typeof MenuWire>;
