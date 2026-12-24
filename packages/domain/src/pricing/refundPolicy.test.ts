import { describe, expect, it } from "vitest";
import { lineValue, mayApproveRefund, refundFeeShare, staffRefundLimit, valueOfPicks, type RefundableLine } from "./refundPolicy.ts";

const line = (over: Partial<RefundableLine> = {}): RefundableLine =>
  ({ orderItemId: "a", quantity: 3, subtotalCents: 1000n, taxCents: 131n, removed: 0, refunded: 0, ...over });

describe("refundFeeShare (04 §7.1)", () => {
  const base = { amountCents: 850n, applicationFeeCents: 100n, feeReturnedCents: 0n } as const;
  it("restaurant or customer fault: DJL Order keeps its fee", () => {
    expect(refundFeeShare({ ...base, responsibility: "RESTAURANT" })).toEqual({ feeRefundCents: 0n, platformCreditCents: 0n });
    expect(refundFeeShare({ ...base, responsibility: "CUSTOMER" })).toEqual({ feeRefundCents: 0n, platformCreditCents: 0n });
  });
  it("canceled after accepting: whatever is left of the fee goes back", () => {
    expect(refundFeeShare({ ...base, responsibility: "CANCELED" }).feeRefundCents).toBe(100n);
    expect(refundFeeShare({ ...base, responsibility: "CANCELED", feeReturnedCents: 30n }).feeRefundCents).toBe(70n);
  });
  it.each(["COURIER", "PLATFORM"] as const)("%s fault: the fee pays first, the rest is owed to the restaurant", (responsibility) => {
    expect(refundFeeShare({ ...base, responsibility })).toEqual({ feeRefundCents: 100n, platformCreditCents: 750n });
    expect(refundFeeShare({ ...base, responsibility, amountCents: 60n })).toEqual({ feeRefundCents: 60n, platformCreditCents: 0n });
  });
  it("EC-260 family: courier fault on the restaurant's own account: at most our own fee, never the order (04 §7.1)", () => {
    const own = { responsibility: "COURIER", courierBilledTo: "RESTAURANT", amountCents: 5723n, applicationFeeCents: 113n, feeReturnedCents: 0n } as const;
    expect(refundFeeShare(own)).toEqual({ feeRefundCents: 113n, platformCreditCents: 0n });
    expect(refundFeeShare({ ...own, feeReturnedCents: 100n })).toEqual({ feeRefundCents: 13n, platformCreditCents: 0n });
    expect(refundFeeShare({ ...own, amountCents: 50n })).toEqual({ feeRefundCents: 50n, platformCreditCents: 0n });
    expect(refundFeeShare({ ...own, courierBilledTo: "PLATFORM", applicationFeeCents: 1203n })).toEqual({ feeRefundCents: 1203n, platformCreditCents: 4520n });
    // Our own mistake is still ours, and a canceled order still returns the fee.
    expect(refundFeeShare({ ...own, responsibility: "PLATFORM" })).toEqual({ feeRefundCents: 113n, platformCreditCents: 5610n });
    expect(refundFeeShare({ ...own, responsibility: "CANCELED" })).toEqual({ feeRefundCents: 113n, platformCreditCents: 0n });
  });
  it("never returns more than the fee over several refunds", () => {
    expect(refundFeeShare({ ...base, responsibility: "PLATFORM", feeReturnedCents: 100n }).feeRefundCents).toBe(0n);
  });
});

describe("items", () => {
  it("refunding units one at a time adds up to the line to the cent", () => {
    const parts = [0, 1, 2].map((refunded) => lineValue(line({ refunded }), 1));
    expect(parts.reduce((s, p) => s + p.foodCents, 0n)).toBe(1000n);
    expect(parts.reduce((s, p) => s + p.taxCents, 0n)).toBe(131n);
  });
  it("refuses items already refunded, removed at acceptance, repeated or from another order", () => {
    expect(() => lineValue(line({ refunded: 3 }), 1)).toThrow(/than was charged/);
    expect(() => lineValue(line({ removed: 2 }), 2)).toThrow(/than was charged/);
    expect(() => lineValue(line(), 0)).toThrow(/than was charged/);
    expect(() => valueOfPicks([line()], [{ orderItemId: "a", quantity: 1 }, { orderItemId: "a", quantity: 1 }])).toThrow(/once/);
    expect(() => valueOfPicks([line()], [{ orderItemId: "b", quantity: 1 }])).toThrow(/not on this order/);
  });
});

describe("limits (09 §1)", () => {
  it("ADM-002: support alone up to $50, everyone else up to $100", () => {
    expect(staffRefundLimit("SUPPORT")).toBe(5_000n);
    expect(staffRefundLimit("ADMIN")).toBe(10_000n);
    expect(mayApproveRefund("OPS", "SUPPORT", 6_000n)).toBe(true);
    expect(mayApproveRefund("SUPPORT", "SUPPORT", 6_000n)).toBe(false);
  });
  it("ADM-003: above $100 one of the two is an ADMIN", () => {
    expect(mayApproveRefund("ADMIN", "OPS", 12_000n)).toBe(true);
    expect(mayApproveRefund("FINANCE", "ADMIN", 12_000n)).toBe(true);
    expect(mayApproveRefund("FINANCE", "OPS", 12_000n)).toBe(false);
    expect(mayApproveRefund("OPS", "ADMIN", 12_000n)).toBe(false);
  });
});
