// The one question a province's sheet asks, as one answer: closed, open everywhere, or open only in chosen cities.
import type { Area, AreaImpactQuery } from "@maple/contracts";

export type ProvinceChoice = "OPEN_ALL" | "OPEN_LISTED" | "CLOSED";

export const choiceOf = (a: Pick<Area, "status" | "city_rule">): ProvinceChoice => (a.status === "CLOSED" ? "CLOSED" : a.city_rule === "ALL" ? "OPEN_ALL" : "OPEN_LISTED");

/** Closing keeps the city rule, so opening again brings back the same cities. */
export const wireOf = (c: ProvinceChoice): Pick<AreaImpactQuery, "status" | "city_rule"> =>
  c === "CLOSED" ? { status: "CLOSED" } : { status: "OPEN", city_rule: c === "OPEN_ALL" ? "ALL" : "LISTED" };

/** What this person may choose, without the state it is in now. Someone who can't open may only make fewer places sell. */
export function choicesFor(a: Pick<Area, "status" | "city_rule">, mayOpen: boolean): readonly ProvinceChoice[] {
  const now = choiceOf(a);
  const all = (["OPEN_ALL", "OPEN_LISTED", "CLOSED"] as const).filter((c) => c !== now);
  return mayOpen ? all : all.filter((c) => c === "CLOSED" || (c === "OPEN_LISTED" && now === "OPEN_ALL"));
}
