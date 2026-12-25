// Dietary tags, spice and allergens. The allergen line is never left out: "not stated" is said in words (CAT-010). A dish
// whose options can add an allergen, or say nothing, never reads as "none" by itself (S3). On the menu it is one quiet
// line under the dish; in the dish sheet (`full`) each fact is its own tag, and the allergen tag follows the choices.
"use client";
import type { PublicItem } from "@maple/contracts";
import { choicesAddAllergens, sumAllergens, type AllergenSum } from "@maple/contracts/choices";
import { useT } from "@maple/i18n";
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
  const stated = none && open ? t("shop.store.allergensByChoice") : words.dish(sum);
  const allergens = !none && !sum.not_stated && !chosen && open ? `${stated} · ${t("shop.store.allergensByChoice")}` : stated;
  const good = [...item.dietary_tags.map((d) => t(`menu.dietary.${d}`)), ...(item.spice_level ? [t("shop.store.spice", { level: item.spice_level })] : [])];
  if (full) {
    return (
      <div className="dish-tags">
        {good.map((g) => <span key={g} className="dish-tag">{g}</span>)}
        <p className="dish-tag" aria-live={chosen ? "polite" : undefined}>{allergens}</p>
      </div>
    );
  }
  return (
    <div className="text-[13px] leading-snug text-ink-subtle">
      <p>{good.length > 0 ? `${good.join(" · ")} · ` : null}{allergens}</p>
    </div>
  );
}
