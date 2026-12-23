import { describe, expect, it } from "vitest";
import { cents, mulDivHalfUp, sumCents, toJsonCents } from "./cents.ts";

describe("cents", () => {
  it("accepts integers and rejects fractions", () => {
    expect(cents(1693)).toBe(1693n);
    expect(() => cents(16.93)).toThrow(/integer/);
  });

  it("sums", () => {
    expect(sumCents([100n, 13n, 1580n])).toBe(1693n);
    expect(sumCents([])).toBe(0n);
  });

  it("rounds half-up", () => {
    expect(mulDivHalfUp(1398n, 130_000n, 1_000_000n)).toBe(182n); // 181.74
    expect(mulDivHalfUp(699n, 130_000n, 1_000_000n)).toBe(91n); // 90.87
    expect(mulDivHalfUp(350n, 50_000n, 1_000_000n)).toBe(18n); // 17.5 → 18
    expect(mulDivHalfUp(2000n, 99_750n, 1_000_000n)).toBe(200n); // 199.5 → 200
  });

  it("refuses negative amounts in rounding", () => {
    expect(() => mulDivHalfUp(-1n, 1n, 1n)).toThrow(/negative/);
  });

  it("converts to JSON numbers safely", () => {
    expect(toJsonCents(5723n)).toBe(5723);
    expect(() => toJsonCents(2n ** 60n)).toThrow(/safe/);
  });
});
