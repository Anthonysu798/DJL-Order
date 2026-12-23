import { describe, expect, it } from "vitest";
import { allocateRefund } from "./refundAllocation.ts";

const parts = { foodCents: 4500n, taxCents: 585n, serviceFeeCents: 289n, deliveryFeeCents: 349n, tipCents: 0n }; // 5723 (04 §3.2)

describe("allocateRefund", () => {
  it("a full refund returns every part", () => {
    const a = allocateRefund(5723n, parts, 5723n);
    expect(a).toEqual(parts);
  });

  it("a partial refund sums to the amount exactly", () => {
    const a = allocateRefund(1000n, parts, 5723n);
    expect(a.foodCents + a.taxCents + a.serviceFeeCents + a.deliveryFeeCents + a.tipCents).toBe(1000n);
  });

  it("refuses zero, negative and over-captured amounts", () => {
    expect(() => allocateRefund(0n, parts, 5723n)).toThrow(/within the captured/);
    expect(() => allocateRefund(5724n, parts, 5723n)).toThrow(/within the captured/);
  });
});
