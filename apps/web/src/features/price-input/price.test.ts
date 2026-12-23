import { describe, expect, it } from "vitest";
import { centsToInput, parsePriceToCents } from "./price.ts";

describe("price input", () => {
  it.each([["12", 1200], ["12.5", 1250], ["12.50", 1250], ["$12.50", 1250], ["12,50", 1250], ["0.99", 99], [" 7 ", 700]])("%s → %i cents", (s, c) => {
    expect(parsePriceToCents(s)).toBe(c);
  });
  it.each(["", "abc", "12.505", "-3", "1e3", "12.5.0", "99999"])("rejects %j", (s) => {
    expect(parsePriceToCents(s)).toBeNull();
  });
  it("round-trips without float error", () => {
    expect(centsToInput(1999)).toBe("19.99");
    expect(parsePriceToCents(centsToInput(1)) ).toBe(1);
    expect(centsToInput(null)).toBe("");
    expect(centsToInput(1999, "fr-CA")).toBe("19,99");
    expect(parsePriceToCents(centsToInput(-5, "fr-CA").replace("-", ""))).toBe(5);
    expect(centsToInput(1999, "zh-Hans")).toBe("19.99");
  });
});
