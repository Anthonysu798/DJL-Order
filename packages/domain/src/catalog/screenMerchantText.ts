// One entry point for every merchant-supplied string (specs/02 §8, specs/10 SEC-030, RT-001–003).
// Names are hard-blocked on any attack signal; longer texts go to admin review and stay DRAFT.
import { COMPACT_PATTERNS, FOLDED_PATTERNS, INJECTION_PATTERNS_VERSION, RAW_PATTERNS, matchPatterns } from "./injectionPatterns.ts";
import { decodedForScreening, stripMarkup, type RemovedKind } from "./markup.ts";
import { cleanUnicode, compact, foldForScreening, leetFold } from "./unicode.ts";

export type MerchantTextField =
  | "STORE_NAME" | "ITEM_NAME" | "OPTION_NAME" | "CATEGORY_NAME"
  | "STORE_DESCRIPTION" | "ITEM_DESCRIPTION" | "ITEM_SHORT_DESCRIPTION" | "PICKUP_INSTRUCTIONS"
  | "REJECT_DETAIL" // staff note shown to the customer when an order is rejected (08 §4)
  | "SAFETY_NOTE"; // why the restaurant stopped itself, read by our staff (EC-243)

// specs/10 SEC-030 caps. TODO(product): confirm the pickup-instructions cap; 01 DDL stores `text`.
export const MAX_LENGTH: Readonly<Record<MerchantTextField, number>> = {
  STORE_NAME: 120, ITEM_NAME: 120, OPTION_NAME: 120, CATEGORY_NAME: 120,
  STORE_DESCRIPTION: 600, ITEM_DESCRIPTION: 600, ITEM_SHORT_DESCRIPTION: 140, PICKUP_INSTRUCTIONS: 280,
  REJECT_DETAIL: 200, SAFETY_NOTE: 1000,
};
/** Inputs above this are refused before any regex runs (bounds work per request). */
export const MAX_RAW_LENGTH = 10_000;

export type ScreenStatus = "OK" | "REVIEW" | "BLOCK";
export type CleanupKind = RemovedKind | "INVISIBLE" | "CONTROL" | "BIDI" | "TRUNCATED";

export interface ScreenResult {
  readonly status: ScreenStatus;
  /** Safe text to store. Only meaningful when status is OK or REVIEW. */
  readonly text: string;
  readonly removed: readonly CleanupKind[];
  /** Attack signals found (pattern ids); empty when clean. */
  readonly signals: readonly string[];
  readonly patternsVersion: string;
}

const NAME_FIELDS: readonly MerchantTextField[] = ["STORE_NAME", "ITEM_NAME", "OPTION_NAME", "CATEGORY_NAME"];
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

function truncate(text: string, max: number): { text: string; cut: boolean } {
  const parts = Array.from(graphemes.segment(text), (s) => s.segment);
  if (parts.length <= max) return { text, cut: false };
  return { text: parts.slice(0, max - 1).join("").trimEnd() + "…", cut: true };
}

function signalsIn(...texts: string[]): string[] {
  const found = new Set<string>();
  for (const raw of texts) {
    if (!raw) continue;
    const folded = foldForScreening(raw);
    for (const id of matchPatterns(folded, FOLDED_PATTERNS)) found.add(id);
    for (const id of matchPatterns(leetFold(folded), FOLDED_PATTERNS)) found.add(id);
    for (const id of matchPatterns(compact(folded), COMPACT_PATTERNS)) found.add(id);
    for (const id of matchPatterns(compact(leetFold(folded)), COMPACT_PATTERNS)) found.add(id);
  }
  return [...found];
}

export function screenMerchantText(field: MerchantTextField, input: string): ScreenResult {
  const result = (status: ScreenStatus, text: string, removed: CleanupKind[], signals: string[]): ScreenResult => ({
    status, text, removed, signals, patternsVersion: INJECTION_PATTERNS_VERSION,
  });
  if (input.length > MAX_RAW_LENGTH) return result("BLOCK", "", [], ["TOO_LONG"]);

  const unicode = cleanUnicode(input);
  const removed: CleanupKind[] = [];
  if (unicode.hadInvisible) removed.push("INVISIBLE");
  if (unicode.hadControl) removed.push("CONTROL");
  if (unicode.hadBidi) removed.push("BIDI");

  const decoded = decodedForScreening(unicode.text);
  const markup = stripMarkup(unicode.text);
  removed.push(...markup.removed);

  const signals = new Set(signalsIn(unicode.text, decoded, markup.text, unicode.hiddenTagText));
  for (const id of matchPatterns(decoded, RAW_PATTERNS)) signals.add(id);
  if (unicode.hiddenTagText) signals.add("HIDDEN_TAG_TEXT");
  if (unicode.hadBidi) signals.add("BIDI_CONTROL");

  const capped = truncate(markup.text, MAX_LENGTH[field]);
  if (capped.cut) removed.push("TRUNCATED");
  const isName = NAME_FIELDS.includes(field);
  if (isName && capped.text.length === 0) signals.add("EMPTY_AFTER_CLEANING");

  const status: ScreenStatus = signals.size === 0 ? "OK" : isName ? "BLOCK" : "REVIEW";
  return result(status, capped.text, removed, [...signals]);
}
