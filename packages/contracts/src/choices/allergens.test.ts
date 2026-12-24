import { describe, expect, it } from "vitest";
import type { PublicGroup } from "../catalog/index.ts";
import { choicesAddAllergens, chosenAllergens, sumAllergens, type AllergenAnswer } from "./index.ts";

const option = (key: string, allergens: AllergenAnswer, nested: string | null = null) =>
  ({ stable_key: key, name: key, price_delta_cents: 0, is_default: false, available: true, allergens, nested_group_key: nested });
const group = (key: string, options: PublicGroup["options"]): [string, PublicGroup] =>
  [key, { stable_key: key, name: key, min_select: 0, max_select: 3, max_qty_per_option: 1, options }];
const groups = new Map([
  group("top", [option("peanut", ["PEANUTS"]), option("pearls", "UNKNOWN"), option("mint", []), option("combo", [], "side")]),
  group("side", [option("bun", ["WHEAT_GLUTEN"])]),
  group("plain", [option("ice", [])]),
]);
const item = { priceCents: 500, groupKeys: ["top"] };
const pick = (...keys: string[]) => new Map([["top", new Map(keys.map((k) => [k, 1]))]]);

describe("S3: allergens of a dish with its choices", () => {
  it("a dish that says none does not read as none with an option that has one", () => {
    expect(chosenAllergens([], item, groups, pick("peanut"))).toEqual({ contains: ["PEANUTS"], not_stated: false });
  });
  it("an option without an answer is said, never counted as none", () => {
    expect(chosenAllergens([], item, groups, pick("pearls"))).toEqual({ contains: [], not_stated: true });
    expect(chosenAllergens(["MILK"], item, groups, pick("pearls", "peanut"))).toEqual({ contains: ["MILK", "PEANUTS"], not_stated: true });
  });
  it("none is said only when the dish and every choice say none", () => {
    expect(chosenAllergens([], item, groups, pick("mint"))).toEqual({ contains: [], not_stated: false });
    expect(chosenAllergens("UNKNOWN", item, groups, pick("mint")).not_stated).toBe(true);
    expect(sumAllergens([])).toEqual({ contains: [], not_stated: true });
  });
  it("counts an option that another option opened", () => {
    const sel = new Map([["top", new Map([["combo", 1]])], ["side", new Map([["bun", 1]])]]);
    expect(chosenAllergens([], item, groups, sel).contains).toEqual(["WHEAT_GLUTEN"]);
  });
  it("knows whether the choices can change the answer", () => {
    expect(choicesAddAllergens(item, groups)).toBe(true);
    expect(choicesAddAllergens({ groupKeys: ["plain"] }, groups)).toBe(false);
  });
});
