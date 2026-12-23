// Modifier group and option checks at publish (specs/02 §2 nested modifiers, §7 BAD_GROUP_BOUNDS, NESTING_TOO_DEEP).
import type { MenuModifierGroup } from "./menu.ts";
import { checkDuplicates, type IssueSink } from "./menuIssues.ts";

/** §7: option price delta must stay within −$50…+$100. */
export const OPTION_DELTA_MIN_CENTS = -5_000;
export const OPTION_DELTA_MAX_CENTS = 10_000;
/** §2: nested modifiers go at most two groups deep (item → group → option → nested group). */
export const MAX_GROUP_DEPTH = 2;

const isCount = (n: number): boolean => Number.isSafeInteger(n) && n >= 0;

function boundsProblem(g: MenuModifierGroup): string | null {
  if (!isCount(g.minSelect) || !isCount(g.maxSelect) || !isCount(g.maxQtyPerOption)) {
    return "minSelect, maxSelect and maxQtyPerOption must be whole numbers ≥ 0.";
  }
  if (g.maxSelect < g.minSelect) return "maxSelect is less than minSelect.";
  if (g.maxSelect < 1) return "maxSelect must be at least 1.";
  if (g.maxQtyPerOption < 1) return "maxQtyPerOption must be at least 1.";
  if (g.minSelect >= 1 && g.options.length === 0) return "Required group has no options.";
  if (g.minSelect > g.options.length) return "minSelect is more than the number of options, so it can never be satisfied.";
  return null;
}

function checkGroup(sink: IssueSink, g: MenuModifierGroup, groupKeys: ReadonlySet<string>): void {
  const bounds = boundsProblem(g);
  if (bounds) sink.error("BAD_GROUP_BOUNDS", bounds, g.stableKey);
  // There is no GROUP_NAME screen field; a group name is shown like an option label, so it is screened as one.
  sink.screen("OPTION_NAME", g.name, g.stableKey, "name");
  sink.screenTranslations("OPTION_NAME", g.nameI18n, g.stableKey, "nameI18n");
  checkDuplicates(sink, g.options.map((o) => o.stableKey), "option", g.stableKey);
  for (const o of g.options) {
    const field = `options[${o.stableKey}]`;
    const delta = o.priceDeltaCents;
    if (!Number.isSafeInteger(delta) || delta < OPTION_DELTA_MIN_CENTS || delta > OPTION_DELTA_MAX_CENTS) {
      sink.error("PRICE_OUT_OF_RANGE", "Option price change must be whole cents between −5000 and +10000.", g.stableKey, `${field}.priceDeltaCents`);
    }
    sink.screen("OPTION_NAME", o.name, g.stableKey, `${field}.name`);
    sink.screenTranslations("OPTION_NAME", o.nameI18n, g.stableKey, `${field}.nameI18n`);
    if (o.nestedGroupKey !== null && !groupKeys.has(o.nestedGroupKey)) {
      sink.error("UNKNOWN_REFERENCE", "Option points to a nested group that is not in this version.", g.stableKey, `${field}.nestedGroupKey`);
    }
  }
}

/**
 * Longest chain of groups starting at each group (a group alone is depth 1). A cycle counts as infinitely
 * deep: it can never be rendered or priced, so it is the same publish blocker as nesting too deep.
 */
function checkNesting(sink: IssueSink, groups: readonly MenuModifierGroup[]): void {
  const byKey = new Map<string, MenuModifierGroup>();
  for (const g of groups) if (!byKey.has(g.stableKey)) byKey.set(g.stableKey, g);
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const cyclic = new Set<string>();

  const depthOf = (key: string): number => {
    const known = depth.get(key);
    if (known !== undefined) return known;
    if (visiting.has(key)) {
      cyclic.add(key);
      return Number.POSITIVE_INFINITY;
    }
    const g = byKey.get(key);
    if (!g) return 0; // unknown nested key: reported as UNKNOWN_REFERENCE
    visiting.add(key);
    let deepest = 0;
    for (const o of g.options) if (o.nestedGroupKey !== null) deepest = Math.max(deepest, depthOf(o.nestedGroupKey));
    visiting.delete(key);
    depth.set(key, 1 + deepest);
    return 1 + deepest;
  };

  for (const key of byKey.keys()) depthOf(key);
  for (const key of cyclic) sink.error("NESTING_TOO_DEEP", "Nested option groups form a cycle.", key);
  for (const [key, d] of depth) {
    if (Number.isFinite(d) && d > MAX_GROUP_DEPTH) {
      sink.error("NESTING_TOO_DEEP", `Nested option groups are ${d} levels deep; the limit is ${MAX_GROUP_DEPTH}.`, key);
    }
  }
}

export function validateGroups(sink: IssueSink, groups: readonly MenuModifierGroup[]): void {
  checkDuplicates(sink, groups.map((g) => g.stableKey), "modifier group");
  const groupKeys = new Set(groups.map((g) => g.stableKey));
  for (const g of groups) checkGroup(sink, g, groupKeys);
  checkNesting(sink, groups);
}
