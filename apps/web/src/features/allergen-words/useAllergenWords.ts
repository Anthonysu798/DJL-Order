"use client";
import type { AllergenAnswer, AllergenSum } from "@maple/contracts/choices";
import { formatList, useLocale, useT } from "@maple/i18n";

export function useAllergenWords() {
  const t = useT();
  const locale = useLocale();
  const list = (contains: Exclude<AllergenAnswer, "UNKNOWN">) => formatList(contains.map((a) => t(`menu.allergen.${a}`)), locale);
  return {
    /** A dish together with its choices. */
    dish: (s: AllergenSum): string => (s.contains.length > 0
      ? t(s.not_stated ? "shop.store.allergensPartly" : "shop.store.allergens", { list: list(s.contains) })
      : t(s.not_stated ? "shop.store.allergensUnknown" : "shop.store.allergensNone")),
    /** One option by itself. */
    option: (a: AllergenAnswer): string => (a === "UNKNOWN" ? t("shop.store.allergensUnknown")
      : a.length > 0 ? t("shop.store.allergens", { list: list(a) }) : t("shop.store.allergensOptionNone")),
  };
}
