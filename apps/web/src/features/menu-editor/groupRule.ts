// An option group's rule in plain words ("Customer must choose 1"), 08 §6.
import type { MenuGroupWire } from "@maple/contracts";
import type { useT } from "@maple/i18n";

export function groupRule(t: ReturnType<typeof useT>, g: Pick<MenuGroupWire, "min_select" | "max_select">): string {
  const { min_select: min, max_select: max } = g;
  if (min === max) return t("menu.groupRule.exactly", { count: min });
  if (min === 0) return t("menu.groupRule.upTo", { count: max });
  return max === 0 ? t("menu.groupRule.atLeast", { min }) : t("menu.groupRule.range", { min, max });
}
