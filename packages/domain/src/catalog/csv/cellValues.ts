// One cell of a menu spreadsheet → a value, or the reason it can't be used (specs/02 §5.2, §6). Money is read digit by
// digit into whole cents; anything that could mean two amounts is refused rather than guessed.
import { ALLERGENS, DIETARY_TAGS, type Allergen, type DietaryTag, type ItemTaxCategory } from "../menu.ts";
import { screenMerchantText, type MerchantTextField } from "../screenMerchantText.ts";
import { OPTION_DELTA_MAX_CENTS, OPTION_DELTA_MIN_CENTS } from "../validateGroups.ts";

export const CSV_PROBLEMS = [
  "MISSING", "BAD_PRICE", "PRICE_OUT_OF_RANGE", "BAD_OPTIONS", "UNKNOWN_VALUE", "RESTRICTED_ITEM", "BAD_LINK", "UNSAFE_TEXT", "DUPLICATE_ITEM", "TOO_MANY", "TOO_LONG",
] as const;
export type CsvProblem = (typeof CSV_PROBLEMS)[number];
export class CellProblem extends Error {
  readonly problem: CsvProblem;
  constructor(problem: CsvProblem) { super(problem); this.name = "CellProblem"; this.problem = problem; }
}
const refuse = (problem: CsvProblem): never => { throw new CellProblem(problem); };

export interface CsvOption { readonly name: string; readonly priceDeltaCents: number }
export interface CsvGroup { readonly name: string; readonly minSelect: number; readonly maxSelect: number; readonly options: readonly CsvOption[] }

const AMOUNT = /^(\d{1,6})(?:[.,](\d{1,2}))?$/; // "1,250" is refused: it could be 1.25 or 1250
const ITEM_MAX = 100_000;
const MAX_OPTIONS = 50;
const MAX_GROUPS = 20;
/** Longer than any real cell; checked before anything else reads it. */
export const MAX_CELL_LENGTH = 5_000;

/** "12.50", "$12.5", "12,50 $" → whole cents. */
export function readAmount(text: string): number {
  const bare = text.replace("$", "").trim(); // nosemgrep: javascript.lang.security.audit.incomplete-sanitization.incomplete-sanitization -- one sign is allowed; AMOUNT refuses the rest
  const m = AMOUNT.exec(bare);
  if (!m) return refuse("BAD_PRICE");
  return Number.parseInt(m[1] ?? "", 10) * 100 + Number.parseInt((m[2] ?? "").padEnd(2, "0"), 10);
}

export function readPrice(text: string): number {
  if (text === "") return refuse("MISSING");
  const cents = readAmount(text);
  return cents > ITEM_MAX ? refuse("PRICE_OUT_OF_RANGE") : cents;
}

/** Names are hard-blocked like in the editor (§8); a description may be held for review instead. */
export function readText(field: MerchantTextField, text: string): string {
  if (text === "") return refuse("MISSING");
  const screened = screenMerchantText(field, text);
  const clean = screened.text.trim();
  if (screened.status === "BLOCK") return refuse("UNSAFE_TEXT");
  if (screened.removed.includes("TRUNCATED")) return refuse("TOO_LONG"); // cut text would look like the owner's own words
  return clean === "" ? refuse("MISSING") : clean;
}

/** What a Chinese keyboard types for the marks these two columns use. */
const WIDE: Readonly<Record<string, string>> = { "：": ":", "；": ";", "｜": "|", "＋": "+", "－": "-", "（": "(", "）": ")" };
const plainMarks = (text: string): string => text.replace(/[：；｜＋－（）]/g, (m) => WIDE[m] ?? m);

/** A price without a sign: "Large 6.50", "Large $6". Could be the full price, so it is never taken as a name or an extra. */
const LOOSE_PRICE = /(\$\s?\d{1,9}([.,]\d{1,2})?|\d[.,]\d{2}\s?\$?)$/;

/** A sum left inside a name: "Upsize +2 - large", "Large $2 more". Dropping it would cost somebody money. */
const LOST_PRICE = /[+$]\s?\$?\d|\s-\$?\d|\d\s?\$/;

/** "Large +1.50": the sign is required, so a full price typed by mistake is caught and never added on top. */
function readOption(text: string): CsvOption {
  const at = Math.max(text.lastIndexOf("+"), text.lastIndexOf(" -") + 1);
  const tail = at < 1 ? "" : text.slice(at + 1).trim();
  if (!/^\$?\s?\d/.test(tail)) return LOOSE_PRICE.test(text) || LOST_PRICE.test(text) ? refuse("BAD_OPTIONS") : { name: readText("OPTION_NAME", text), priceDeltaCents: 0 };
  const name = text.slice(0, at).trim();
  if (LOST_PRICE.test(name)) refuse("BAD_OPTIONS");
  const cents = readAmount(tail);
  const delta = text[at] === "-" ? 0 - cents : cents;
  if (delta < OPTION_DELTA_MIN_CENTS || delta > OPTION_DELTA_MAX_CENTS) refuse("PRICE_OUT_OF_RANGE");
  return { name: readText("OPTION_NAME", name), priceDeltaCents: delta };
}

function readOptions(text: string): CsvOption[] {
  const options = text.split("|").map((o) => o.trim()).filter((o) => o !== "").map(readOption);
  if (options.length === 0 || new Set(options.map((o) => nameKey(o.name))).size !== options.length) refuse("BAD_OPTIONS");
  return options.length > MAX_OPTIONS ? refuse("TOO_MANY") : options;
}

/** Same name whatever the case, so a second upload finds what the first one made. */
export const nameKey = (name: string): string => name.normalize("NFKC").trim().toLowerCase();

/** "Small | Large +1.50", or with its own title: "Taille: Petit | Grand +1,50". One must be chosen. */
export function readSizes(cell: string): CsvGroup[] {
  if (cell === "") return [];
  const text = plainMarks(cell);
  const colon = text.indexOf(":");
  const name = colon < 0 ? "Size" : readText("OPTION_NAME", text.slice(0, colon));
  return [{ name, minSelect: 1, maxSelect: 1, options: readOptions(text.slice(colon + 1)) }];
}

/** "(1)" = exactly one, "(0-3)" = up to three, nothing = as many as they like. */
function readRule(title: string, options: number): { readonly name: string; readonly min: number; readonly max: number } {
  // No regular expression over the whole title: a cell of blanks would make one crawl.
  const open = title.endsWith(")") ? title.lastIndexOf("(") : -1;
  const m = open < 0 ? null : /^(\d{1,2})(?:\s?[-–]\s?(\d{1,2}))?$/.exec(title.slice(open + 1, -1).trim());
  if (!m) return { name: title, min: 0, max: options };
  const min = Number.parseInt(m[1] ?? "", 10);
  const max = m[2] === undefined ? min : Number.parseInt(m[2], 10);
  return max < 1 || max < min || min > options || max > MAX_OPTIONS ? refuse("BAD_OPTIONS") : { name: title.slice(0, open).trim(), min, max };
}

/** "Sugar (1): 0% | 50% | 100%; Toppings (0-3): Pearls +0.75 | Pudding +0.75". */
export function readGroups(cell: string): CsvGroup[] {
  const parts = plainMarks(cell).split(";").map((p) => p.trim()).filter((p) => p !== "");
  if (parts.length > MAX_GROUPS - 1) refuse("TOO_MANY");
  const groups = parts.map((part) => {
    const colon = part.indexOf(":");
    if (colon < 1) return refuse("BAD_OPTIONS");
    const options = readOptions(part.slice(colon + 1));
    const rule = readRule(part.slice(0, colon).trim(), options.length);
    return { name: readText("OPTION_NAME", rule.name), minSelect: rule.min, maxSelect: rule.max, options };
  });
  return new Set(groups.map((g) => nameKey(g.name))).size === groups.length ? groups : refuse("BAD_OPTIONS");
}

const words = (text: string): string[] => text.split(/[;,|；，、]/).map(code).filter((w) => w !== "");
const code = (text: string): string => text.trim().toUpperCase().replace(/[\s/-]+/g, "_");
const oneOf = <T extends string>(all: readonly T[], value: string): T => all.find((v) => v === value) ?? refuse("UNKNOWN_VALUE");

/** Blank = not stated. "NONE" = the restaurant says none of the priority allergens (§6). Never assumed. */
export function readAllergens(text: string): Allergen[] | null {
  const found = words(text);
  if (found.length === 0) return null;
  return found.length === 1 && found[0] === "NONE" ? [] : [...new Set(found.map((w) => oneOf(ALLERGENS, w)))];
}

export const readDietary = (text: string): DietaryTag[] => [...new Set(words(text).map((w) => oneOf(DIETARY_TAGS, w)))];

const SOLD: readonly ItemTaxCategory[] = ["PREPARED_FOOD", "BEVERAGE", "ZERO_RATED_GROCERY", "EXEMPT"];
/** Blank = not stated; a new item then starts as prepared food, like in the editor (08 §3 step 5). */
export function readTaxCategory(text: string): ItemTaxCategory | null {
  const value = code(text);
  if (value === "") return null;
  return ["ALCOHOL", "CANNABIS", "TOBACCO"].includes(value) ? refuse("RESTRICTED_ITEM") : oneOf(SOLD, value);
}

/** Only an https address with no sign-in details inside it; the picture itself is never fetched by the server. */
export function readImageUrl(text: string): string | null {
  if (text === "") return null;
  const m = /^https:\/\/([^/?#\s\\]+)([/?#][^\s\\<>"]*)?$/i.exec(text);
  return m && text.length <= 2_048 && !(m[1] ?? "").includes("@") ? text : refuse("BAD_LINK");
}
