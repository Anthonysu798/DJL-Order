// What a dish and the chosen options say about allergens, put together (02 §6, CAT-010). One rule for the website, the chat
// cards and the cart: an answer nobody gave stays "not stated" and never counts as "none".
import type { PublicAllergens, PublicGroup } from "../catalog/index.ts";
import type { z } from "zod";
import { activeGroupKeys, type ChoiceItem, type Selection } from "./optionSelection.ts";

export type AllergenAnswer = z.infer<typeof PublicAllergens>;
type Allergen = Exclude<AllergenAnswer, "UNKNOWN">[number];

export interface AllergenSum {
  readonly contains: Allergen[];
  /** The restaurant said nothing about at least one part. */
  readonly not_stated: boolean;
}

export function sumAllergens(parts: readonly AllergenAnswer[]): AllergenSum {
  const contains = new Set<Allergen>();
  let notStated = parts.length === 0;
  for (const p of parts) {
    if (p === "UNKNOWN") notStated = true;
    else for (const a of p) contains.add(a);
  }
  return { contains: [...contains], not_stated: notStated };
}

type Groups = ReadonlyMap<string, PublicGroup>;

/** The dish with exactly these choices. */
export function chosenAllergens(dish: AllergenAnswer, item: ChoiceItem, groups: Groups, sel: Selection): AllergenSum {
  const options = activeGroupKeys(item, groups, sel).flatMap((key) =>
    (groups.get(key)?.options ?? []).filter((o) => (sel.get(key)?.get(o.stable_key) ?? 0) > 0).map((o) => o.allergens));
  return sumAllergens([dish, ...options]);
}

/** Whether any option of this dish, also one that another option opens, has an allergen or no answer. */
export function choicesAddAllergens(item: Pick<ChoiceItem, "groupKeys">, groups: Groups): boolean {
  const queue = [...item.groupKeys];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const key = queue.shift();
    if (key === undefined || seen.has(key)) continue;
    seen.add(key);
    for (const o of groups.get(key)?.options ?? []) {
      if (o.allergens === "UNKNOWN" || o.allergens.length > 0) return true;
      if (o.nested_group_key) queue.push(o.nested_group_key);
    }
  }
  return false;
}
