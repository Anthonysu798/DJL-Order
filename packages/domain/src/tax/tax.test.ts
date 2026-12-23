import { describe, expect, it } from "vitest";
import { assertSellableCategory, qualifiesForOntarioRelief, taxFor, totalTax } from "./calculate.ts";
import { CA_2026_12_1, taxRulesAt, taxRulesOf } from "./rules.ts";

const on = { province: "ON" as const, rules: CA_2026_12_1 };
const qc = { province: "QC" as const, rules: CA_2026_12_1 };

describe("tax engine (specs/03 §3)", () => {
  it("Ontario HST 13% per line, half-up", () => {
    expect(totalTax(taxFor(1398n, "PREPARED_FOOD", on))).toBe(182n);
    expect(totalTax(taxFor(100n, "SERVICE_FEE", on))).toBe(13n);
    expect(totalTax(taxFor(699n, "DELIVERY", on))).toBe(91n);
  });

  it("Quebec computes GST and QST separately on the same base", () => {
    const lines = taxFor(2000n, "PREPARED_FOOD", qc);
    expect(lines.map((l) => [l.type, l.taxCents])).toEqual([["GST", 100n], ["QST", 200n]]);
  });

  it("untaxed categories carry no tax", () => {
    expect(taxFor(500n, "ZERO_RATED_GROCERY", on)).toEqual([]);
    expect(taxFor(500n, "EXEMPT", qc)).toEqual([]);
  });

  it("Ontario ≤ $4 relief taxes food at 5% but fees at 13%", () => {
    const relief = { ...on, ontarioFoodRelief: true };
    expect(totalTax(taxFor(350n, "PREPARED_FOOD", relief))).toBe(18n);
    expect(totalTax(taxFor(100n, "SERVICE_FEE", relief))).toBe(13n);
    expect(qualifiesForOntarioRelief("ON", [200n, 200n])).toBe(true);
    expect(qualifiesForOntarioRelief("ON", [200n, 201n])).toBe(false);
    expect(qualifiesForOntarioRelief("QC", [100n])).toBe(false);
  });

  it("blocks alcohol, cannabis and tobacco", () => {
    expect(() => assertSellableCategory("ALCOHOL")).toThrow(/cannot be sold/);
    expect(() => assertSellableCategory("PREPARED_FOOD")).not.toThrow();
  });
});

describe("EC-041: a tax change at midnight", () => {
  const next = { ...CA_2026_12_1, version: "ca-next" };
  const change = new Date("2027-07-01T04:00:00Z"); // midnight in Toronto
  const periods = [{ from: new Date(0), rules: CA_2026_12_1 }, { from: change, rules: next }];
  it("a quote uses the rules in force when it is made; a quote from before keeps its own", () => {
    expect(taxRulesAt(new Date(change.getTime() - 1), periods).version).toBe(CA_2026_12_1.version);
    expect(taxRulesAt(change, periods).version).toBe("ca-next");
    expect(taxRulesOf(CA_2026_12_1.version, periods)).toBe(CA_2026_12_1);
    expect(() => taxRulesOf("made-up", periods)).toThrow();
  });
});
