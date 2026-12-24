// Dietary tags, spice and allergens. The allergen line is never left out: "not stated" is said in words (CAT-010). A dish
// whose options can add an allergen, or say nothing, never reads as "none" by itself (S3).
"use client";
import type { PublicItem } from "@maple/contracts";
import { choicesAddAllergens, sumAllergens, type AllergenSum } from "@maple/contracts/choices";
import { useT } from "@maple/i18n";
import { cx } from "@maple/ui";
import { useAllergenWords } from "../allergen-words/index.ts";
import type { Groups } from "./menuModel.ts";

interface Props {
  readonly item: PublicItem;
  readonly groups: Groups;
  readonly full?: boolean;
  /** The dish with what is chosen so far; left out on the menu, where nothing is chosen. */
  readonly chosen?: AllergenSum;
}

export function ItemFacts({ item, groups, full = false, chosen }: Props) {
  const t = useT();
  const words = useAllergenWords();
  const sum = chosen ?? sumAllergens([item.allergens]);
  const open = choicesAddAllergens({ groupKeys: item.group_keys }, groups);
  const none = sum.contains.length === 0 && !sum.not_stated;
  const allergens = none && open ? t("shop.store.allergensByChoice") : words.dish(sum);
  const good = [...item.dietary_tags.map((d) => t(`menu.dietary.${d}`)), ...(item.spice_level ? [t("shop.store.spice", { level: item.spice_level })] : [])];
  return (
    <div className={cx("flex flex-col gap-0.5 text-ink-subtle", full ? "text-sm" : "text-[13px] leading-snug")}>
      {good.length > 0 ? <p className="text-ink-muted">{good.join(" · ")}</p> : null}
      <p aria-live={chosen ? "polite" : undefined}>{allergens}{!none && !sum.not_stated && !chosen && open ? ` · ${t("shop.store.allergensByChoice")}` : null}</p>
    </div>
  );
}
