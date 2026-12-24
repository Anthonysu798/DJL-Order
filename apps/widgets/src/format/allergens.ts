// Allergens in words for the menu and the cart (S3, CAT-010). An answer nobody gave is said, never read as "none".
import type { AllergenAnswer, AllergenSum } from "@maple/contracts/choices";
import { formatList, useLocale, useT } from "@maple/i18n/agent";

export function useAllergenWords() {
  const t = useT();
  const locale = useLocale();
  const list = (contains: Exclude<AllergenAnswer, "UNKNOWN">) => formatList(contains.map((a) => t(`agent.allergen.${a}`)), locale);
  return {
    /** A dish together with its choices. */
    dish: (s: AllergenSum): string => (s.contains.length > 0
      ? t(s.not_stated ? "agent.widget.containsPartly" : "agent.widget.contains", { list: list(s.contains) })
      : t(s.not_stated ? "agent.widget.allergensUnknown" : "agent.widget.noAllergens")),
    /** One option by itself. */
    option: (a: AllergenAnswer): string => (a === "UNKNOWN" ? t("agent.widget.allergensUnknown")
      : a.length > 0 ? t("agent.widget.contains", { list: list(a) }) : t("agent.widget.optionNoAllergens")),
  };
}
