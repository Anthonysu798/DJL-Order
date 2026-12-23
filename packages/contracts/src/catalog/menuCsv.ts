// Menu spreadsheet upload (specs/02 §5.2, CAT-015). Mirrors domain catalog/csv; the screen maps `problem` to copy, and
// nothing from the file is echoed.
import { z } from "zod";
import { DraftResponse } from "./draft.ts";

export const MENU_CSV_MAX_BYTES = 2 * 1024 * 1024;
export const MENU_CSV_COLUMN_VALUES = ["category", "item_name", "description", "price", "size_options", "option_groups", "tax_category", "allergens", "dietary_tags", "image_url"] as const;
export const MENU_CSV_PROBLEM_VALUES = [
  "MISSING", "BAD_PRICE", "PRICE_OUT_OF_RANGE", "BAD_OPTIONS", "UNKNOWN_VALUE", "RESTRICTED_ITEM", "BAD_LINK", "UNSAFE_TEXT", "DUPLICATE_ITEM", "TOO_MANY", "TOO_LONG",
] as const;

export const MenuCsvRowError = z.strictObject({
  /** As a spreadsheet numbers it: the header is line 1. */
  line: z.number().int().min(2), column: z.enum(MENU_CSV_COLUMN_VALUES), problem: z.enum(MENU_CSV_PROBLEM_VALUES),
});

export const MenuCsvImportResponse = z.strictObject({
  draft: DraftResponse,
  added: z.number().int().min(0),
  updated: z.number().int().min(0),
  skipped_rows: z.number().int().min(0),
  row_errors: z.array(MenuCsvRowError).max(500),
});

export type MenuCsvRowError = z.infer<typeof MenuCsvRowError>;
export type MenuCsvImportResponse = z.infer<typeof MenuCsvImportResponse>;
