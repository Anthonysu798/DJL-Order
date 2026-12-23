// Dietary tags, spice and allergens. The allergen line is never left out: "not stated" is said in words (CAT-010).
"use client";
import type { PublicItem } from "@maple/contracts";
import { formatList, useLocale, useT } from "@maple/i18n";
import { cx } from "@maple/ui";

export function ItemFacts({ item, full = false }: { readonly item: PublicItem; readonly full?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const a = item.allergens;
  const allergens = a === "UNKNOWN" ? t("shop.store.allergensUnknown") : a.length === 0 ? t("shop.store.allergensNone")
    : t("shop.store.allergens", { list: formatList(a.map((x) => t(`menu.allergen.${x}`)), locale) });
  const good = [...item.dietary_tags.map((d) => t(`menu.dietary.${d}`)), ...(item.spice_level ? [t("shop.store.spice", { level: item.spice_level })] : [])];
  return (
    <div className={cx("flex flex-col gap-0.5 text-ink-subtle", full ? "text-sm" : "text-[13px] leading-snug")}>
      {good.length > 0 ? <p className="text-ink-muted">{good.join(" · ")}</p> : null}
      <p>{allergens}</p>
    </div>
  );
}
