// A menu spreadsheet → items ready to join the draft, plus one entry for every cell that can't be used (specs/02 §5.2,
// CAT-015). A row with a problem is left out whole: half an item is worse than a missing one. Values are never echoed.
import type { Allergen, DietaryTag, ItemTaxCategory } from "../menu.ts";
import { CellProblem, MAX_CELL_LENGTH, nameKey, readAllergens, readDietary, readGroups, readImageUrl, readPrice, readSizes, readTaxCategory, readText, type CsvGroup, type CsvProblem } from "./cellValues.ts";
import { parseCsv, type CsvRow } from "./parseCsv.ts";

export const MENU_CSV_COLUMNS = ["category", "item_name", "description", "price", "size_options", "option_groups", "tax_category", "allergens", "dietary_tags", "image_url"] as const;
export type MenuCsvColumn = (typeof MENU_CSV_COLUMNS)[number];
const REQUIRED: readonly MenuCsvColumn[] = ["category", "item_name", "price"];
export const MENU_CSV_MAX_ROWS = 1_000;

/** Null or empty = the cell was blank: an item already on the menu keeps what it has. */
export interface CsvItem {
  readonly line: number;
  readonly category: string;
  readonly name: string;
  readonly description: string | null;
  readonly priceCents: number;
  readonly groups: readonly CsvGroup[];
  readonly taxCategory: ItemTaxCategory | null;
  readonly allergens: readonly Allergen[] | null;
  readonly dietaryTags: readonly DietaryTag[];
  readonly imageUrl: string | null;
}
export interface CsvRowError { readonly line: number; readonly column: MenuCsvColumn; readonly problem: CsvProblem }
export type MenuCsvFileProblem = "EMPTY" | "TOO_MANY_ROWS" | "BROKEN_QUOTES" | "MISSING_COLUMNS";
export type MenuCsvResult =
  | { readonly ok: true; readonly items: readonly CsvItem[]; readonly errors: readonly CsvRowError[]; readonly rows: number }
  | { readonly ok: false; readonly problem: MenuCsvFileProblem; readonly columns?: readonly MenuCsvColumn[] };

function columnsOf(header: CsvRow): Map<MenuCsvColumn, number> {
  const found = new Map<MenuCsvColumn, number>();
  header.cells.forEach((cell, at) => {
    const column = MENU_CSV_COLUMNS.find((c) => c === cell.toLowerCase().replace(/[\s-]+/g, "_"));
    if (column && !found.has(column)) found.set(column, at);
  });
  return found;
}

/** Reads every cell even after one fails, so the owner fixes a row once. */
function readRow(row: CsvRow, columns: ReadonlyMap<MenuCsvColumn, number>, errors: CsvRowError[]): CsvItem | null {
  const before = errors.length;
  const read = <T>(column: MenuCsvColumn, fn: (text: string) => T): T | null => {
    const at = columns.get(column);
    try {
      const text = at === undefined ? "" : row.cells[at] ?? "";
      if (text.length > MAX_CELL_LENGTH) throw new CellProblem("TOO_LONG");
      return fn(text);
    } catch (error) {
      if (!(error instanceof CellProblem)) throw error;
      errors.push({ line: row.line, column, problem: error.problem });
      return null;
    }
  };
  const category = read("category", (t) => readText("CATEGORY_NAME", t));
  const name = read("item_name", (t) => readText("ITEM_NAME", t));
  const description = read("description", (t) => (t === "" ? null : readText("ITEM_DESCRIPTION", t)));
  const priceCents = read("price", readPrice);
  const sizes = read("size_options", readSizes) ?? [];
  const options = read("option_groups", readGroups) ?? [];
  if (sizes[0] && options.some((g) => nameKey(g.name) === nameKey(sizes[0]?.name ?? ""))) errors.push({ line: row.line, column: "option_groups", problem: "BAD_OPTIONS" });
  const taxCategory = read("tax_category", readTaxCategory);
  const allergens = read("allergens", readAllergens);
  const dietaryTags = read("dietary_tags", readDietary) ?? [];
  const imageUrl = read("image_url", readImageUrl);
  if (errors.length > before || category === null || name === null || priceCents === null) return null;
  return { line: row.line, category, name, description, priceCents, groups: [...sizes, ...options], taxCategory, allergens, dietaryTags, imageUrl };
}

export function readMenuCsv(text: string): MenuCsvResult {
  const parsed = parseCsv(text, MENU_CSV_MAX_ROWS + 1);
  if (parsed === null) return { ok: false, problem: "BROKEN_QUOTES" };
  const [header, ...rows] = parsed.rows;
  if (!header) return { ok: false, problem: "EMPTY" };
  const columns = columnsOf(header);
  const missing = REQUIRED.filter((c) => !columns.has(c));
  if (missing.length > 0) return { ok: false, problem: "MISSING_COLUMNS", columns: missing };
  if (parsed.tooMany) return { ok: false, problem: "TOO_MANY_ROWS" };
  if (rows.length === 0) return { ok: false, problem: "EMPTY" };

  const errors: CsvRowError[] = [];
  const items: CsvItem[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const item = readRow(row, columns, errors);
    if (!item) continue;
    const key = `${nameKey(item.category)}\n${nameKey(item.name)}`;
    if (seen.has(key)) errors.push({ line: row.line, column: "item_name", problem: "DUPLICATE_ITEM" });
    else items.push(item);
    seen.add(key);
  }
  return { ok: true, items, errors, rows: rows.length };
}
