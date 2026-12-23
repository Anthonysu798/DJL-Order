import { describe, expect, it } from "vitest";
import { dishSearchText } from "./dishTerms.ts";

const any = (query: string) => dishSearchText(query).split(" or ");

describe("dishSearchText", () => {
  it("EC-003: a general word finds the dishes it covers", () => {
    expect(any("best noodles")).toEqual(expect.arrayContaining(["best noodles", "noodles", "pho", "ramen", "pad thai"]));
    expect(any("面条")).toContain("pho");
    expect(any("bubble tea")).toContain("milk tea");
  });
  it("keeps the other words, so spicy noodles stay spicy", () => {
    expect(any("spicy noodles")).toContain("spicy ramen");
    expect(any("spicy noodles")).not.toContain("ramen");
  });
  it("one dish doesn't bring the others", () => { expect(any("pho")).toEqual(["pho"]); });
  it("reads one and many alike", () => {
    expect(any("taco")).toEqual(["taco", "tacos"]);
    expect(any("fish tacos")).toEqual(["fish tacos", "fish taco"]);
    expect(any("swiss")).toEqual(["swiss"]);
  });
  it("keeps a name made only of everyday words", () => { expect(any("The Best Place")).toContain("the best place"); });
  it.each(['"beef pho"', "noodles -shrimp", "pho or ramen"])("leaves %s as it was typed", (q) => { expect(dishSearchText(q)).toBe(q); });
});
