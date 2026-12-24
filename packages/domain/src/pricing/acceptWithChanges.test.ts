import { describe, expect, it } from "vitest";
import { DomainError } from "../errors.ts";
import { CA_2026_12_1 } from "../tax/index.ts";
import { repriceAfterRemovals } from "./acceptWithChanges.ts";
import { priceCart } from "./priceCart.ts";
import type { PriceCartInput, PricedLineInput } from "./types.ts";

const line = (lineId: string, unitPriceCents: bigint, qty = 1): PricedLineInput => ({ lineId, unitPriceCents, qty, taxCategory: "PREPARED_FOOD", options: [] });
const base: PriceCartInput = {
  lines: [line("tea", 600n, 2), line("chicken", 800n)],
  feePolicy: { payer: "CUSTOMER", amountCents: 100n }, taxRules: CA_2026_12_1, province: "ON", fulfillment: "PICKUP",
};
const original = priceCart(base);

describe("repriceAfterRemovals (04 §6, 08 §4.3 accept with changes)", () => {
  it.each([["PLATFORM", 1003n], ["RESTAURANT", 113n]] as const)("courier billed to the %s: a removed dish leaves the fee at %d", (billedTo, fee) => {
    const withCourier: PriceCartInput = { ...base, fulfillment: "DELIVERY", delivery: { customerFeeCents: 699n, mode: "PLATFORM_COURIER_API", billedTo }, tip: { amountCents: 100n } };
    const before = priceCart(withCourier);
    expect(before.totalCents).toBe(2373n + 699n + 91n + 100n);
    const r = repriceAfterRemovals({ base: withCourier, original: before, removals: new Map([["tea", 1]]) });
    expect(r.captureCents).toBe(3263n - 678n);
    expect(r.applicationFeeCents).toBe(fee);
  });

  it("golden: removing one $6.00 tea in Ontario lowers the capture by 600 + 78 HST; fee and app fee unchanged", () => {
    expect(original.totalCents).toBe(2000n + 260n + 100n + 13n); // 2373
    const r = repriceAfterRemovals({ base, original, removals: new Map([["tea", 1]]) });
    expect(r.priced.subtotalCents).toBe(1400n);
    expect(r.priced.foodTaxCents).toBe(182n);
    expect(r.captureCents).toBe(2373n - 678n);
    expect(r.reductionCents).toBe(678n);
    expect(r.applicationFeeCents).toBe(original.applicationFeeCents);
    expect(r.priced.serviceFeeCents).toBe(original.serviceFeeCents);
    expect(r.lines).toEqual([{ lineId: "tea", qty: 1 }, { lineId: "chicken", qty: 1 }]);
  });

  it("removing a whole line drops it; a tip in cents stays as it was", () => {
    const withTip: PriceCartInput = { ...base, fulfillment: "DELIVERY", delivery: { customerFeeCents: 499n, mode: "PLATFORM_COURIER_API" }, tip: { percent: 10 } };
    const r = repriceAfterRemovals({ base: withTip, original: priceCart(withTip), removals: new Map([["chicken", 1]]) });
    expect(r.lines).toEqual([{ lineId: "tea", qty: 2 }]);
    expect(r.priced.tipCents).toBe(priceCart(withTip).tipCents); // 10 % of the original food, not re-derived
    expect(r.priced.deliveryFeeCents).toBe(499n);
  });

  it("refuses a food reduction over 50 % of the food subtotal (CHANGES_TOO_LARGE)", () => {
    const run = () => repriceAfterRemovals({ base, original, removals: new Map([["tea", 2]]) }); // 1200 of 2000 = 60 %
    expect(run).toThrow(DomainError);
    expect(run).toThrow(expect.objectContaining({ code: "CHANGES_TOO_LARGE" }));
  });

  it("refuses removing everything, unknown lines, more than ordered, or no change at all", () => {
    const codeOf = (removals: Map<string, number>) => {
      try {
        repriceAfterRemovals({ base, original, removals });
        return "none";
      } catch (e) {
        return e instanceof DomainError ? e.code : "other";
      }
    };
    expect(codeOf(new Map([["tea", 2], ["chicken", 1]]))).toBe("CHANGES_TOO_LARGE");
    expect(codeOf(new Map([["ghost", 1]]))).toBe("LINE_NOT_FOUND");
    expect(codeOf(new Map([["chicken", 2]]))).toBe("INVALID_QUANTITY");
    expect(codeOf(new Map([["chicken", 0]]))).toBe("INVALID_QUANTITY");
    expect(codeOf(new Map())).toBe("INVALID_QUANTITY");
  });

  it("a discount larger than the new subtotal is capped", () => {
    const discounted = { ...base, discountCents: 1500n };
    const r = repriceAfterRemovals({ base: discounted, original: priceCart(discounted), removals: new Map([["chicken", 1]]) });
    expect(r.priced.discountCents).toBe(1200n);
    expect(r.captureCents).toBeLessThan(priceCart(discounted).totalCents);
  });
});
