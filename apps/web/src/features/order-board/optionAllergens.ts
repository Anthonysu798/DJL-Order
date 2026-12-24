// What the chosen options of one line add, for the ticket and the card (S3, 08 §4.8): each option with an allergen by its
// name, then the ones the restaurant's own menu says nothing about. Options that say "none" need no line.
import type { BoardOrder } from "@maple/contracts";
import { formatList, type Locale, type MessageKey } from "@maple/i18n";

type T = (key: MessageKey, vars?: Record<string, string>) => string;

export function optionAllergenLines(item: BoardOrder["items"][number], t: T, locale: Locale): readonly string[] {
  const answers = item.options.map((name, i) => ({ name, allergens: item.option_allergens[i] ?? "UNKNOWN" }));
  const lines = answers.flatMap(({ name, allergens }) => (allergens === "UNKNOWN" || allergens.length === 0 ? []
    : [t("board.kitchen.optionAllergens", { name, list: formatList(allergens.map((a) => t(`menu.allergen.${a}`)), locale) })]));
  const silent = answers.filter((a) => a.allergens === "UNKNOWN").map((a) => a.name);
  return silent.length === 0 ? lines : [...lines, t("board.kitchen.optionNotStated", { list: formatList(silent, locale) })];
}
