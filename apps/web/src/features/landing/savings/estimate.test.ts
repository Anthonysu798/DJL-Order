import { describe, expect, it } from "vitest";
import { chartTop, dollars, estimate, thousands } from "./estimate.ts";

describe("what a restaurant keeps", () => {
  it("matches the sums written on the page: $40 leaves about $38 here and $30 at 25%", () => {
    expect(estimate({ orders: 300, averageDollars: 40, commissionPercent: 25 })).toEqual({ here: 3836, there: 3000, monthly: 250_800 });
  });
  it("says so when no commission leaves more than card processing does", () => {
    expect(estimate({ orders: 100, averageDollars: 20, commissionPercent: 0 }).monthly).toBeLessThan(0);
  });
  it("stays in whole cents across the sliders", () => {
    for (let averageDollars = 15; averageDollars <= 120; averageDollars += 7) for (let commissionPercent = 0; commissionPercent <= 35; commissionPercent += 5) {
      const e = estimate({ orders: 2000, averageDollars, commissionPercent });
      expect([e.here, e.there, e.monthly].every(Number.isSafeInteger)).toBe(true);
      expect(chartTop(e, 2000)).toBeGreaterThanOrEqual(Math.max(e.here, e.there) * 24_000);
    }
  });
  it("writes whole dollars in the reader's way", () => {
    expect(dollars(256_200, "en-CA")).toBe("$2,562");
    expect([thousands(15_000_000, "en-CA"), thousands(150_000_000, "en-CA")]).toEqual(["$150K", "$1,500K"]);
    expect(thousands(15_000_000, "fr-CA").replace(/\s/g, " ")).toBe("150 k$");
  });
});
