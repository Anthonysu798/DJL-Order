import { describe, expect, it } from "vitest";
import { assertCaptureAmount, resolvePaymentFromProvider, transitionPayment, type ProviderObservation } from "./payment.ts";
import { deriveRefundDimension, reserveRefund, settleRefund, transitionRefund, type ReserveInput } from "./refund.ts";

const expected = { accountId: "acct_1", authorizedCents: 1808n };
const seen = (over: Partial<ProviderObservation>): ProviderObservation => ({
  piStatus: "requires_capture", accountId: "acct_1", currency: "cad", amountCents: 1808n, ...over,
});

describe("payment (specs/01 §4.2, 04 §6)", () => {
  it("capture and void start only from AUTHORIZED", () => {
    expect(transitionPayment("AUTHORIZED", "CAPTURE_PENDING")).toBe("CAPTURE_PENDING");
    expect(() => transitionPayment("VOIDED", "CAPTURE_PENDING")).toThrow(/not allowed/);
    expect(() => transitionPayment("CAPTURED", "VOID_PENDING")).toThrow(/not allowed/);
    expect(() => transitionPayment("CAPTURE_FAILED", "CAPTURE_PENDING")).toThrow(/not allowed/);
  });

  it("UNKNOWN resolves only from what Stripe reports", () => {
    expect(resolvePaymentFromProvider("UNKNOWN", seen({ piStatus: "succeeded" }), expected)).toEqual({ status: "CAPTURED" });
    expect(resolvePaymentFromProvider("UNKNOWN", seen({ piStatus: "canceled" }), expected)).toEqual({ status: "VOIDED" });
    expect(resolvePaymentFromProvider("CAPTURE_FAILED", seen({}), expected)).toEqual({ status: "AUTHORIZED" });
    expect(resolvePaymentFromProvider("CAPTURE_PENDING", seen({ piStatus: "processing" }), expected)).toEqual({ status: "CAPTURE_PENDING" });
  });

  it("a mismatching account, amount or currency is never trusted", () => {
    for (const bad of [{ accountId: "acct_evil" }, { amountCents: 1807n }, { currency: "usd" }, { piStatus: "requires_payment_method" as const }]) {
      expect(resolvePaymentFromProvider("UNKNOWN", seen(bad), expected)).toEqual({ status: "UNKNOWN", exception: "PAYMENT_MISMATCH" });
    }
  });

  it("settled payments cannot be 'resolved' again", () => {
    expect(() => resolvePaymentFromProvider("CAPTURED", seen({}), expected)).toThrow(/not awaiting/);
  });

  it("invariant 4: capture amount is 1..authorized", () => {
    expect(assertCaptureAmount(1808n, 1500n)).toBe(1500n);
    expect(() => assertCaptureAmount(1808n, 1809n)).toThrow(/between/);
    expect(() => assertCaptureAmount(1808n, 0n)).toThrow(/between/);
  });
});

const ledger = (over: Partial<ReserveInput>): ReserveInput => ({
  paymentStatus: "CAPTURED", openDispute: false, capturedCents: 1808n, refundedCents: 0n, pendingCents: 0n, amountCents: 500n, ...over,
});

describe("refunds (specs/01 §4.3, §5.5, 04 §7)", () => {
  it("reserve → succeed moves NONE → PENDING → PARTIAL → PENDING → FULL", () => {
    let l = reserveRefund(ledger({}));
    expect(deriveRefundDimension(l)).toBe("PENDING");
    l = settleRefund(l, 500n, "SUCCEEDED");
    expect(deriveRefundDimension(l)).toBe("PARTIAL");
    l = reserveRefund({ ...ledger({}), ...l, amountCents: 1308n });
    expect(deriveRefundDimension(l)).toBe("PENDING");
    expect(deriveRefundDimension(settleRefund(l, 1308n, "SUCCEEDED"))).toBe("FULL");
  });

  it("a failed refund releases its reservation (PENDING → NONE)", () => {
    const l = settleRefund(reserveRefund(ledger({})), 500n, "FAILED");
    expect(l).toEqual({ capturedCents: 1808n, refundedCents: 0n, pendingCents: 0n });
    expect(deriveRefundDimension(l)).toBe("NONE");
  });

  it("invariant 5: pending + succeeded + new never exceeds captured", () => {
    expect(() => reserveRefund(ledger({ refundedCents: 1000n, pendingCents: 500n, amountCents: 309n }))).toThrow(/exceed/);
    expect(reserveRefund(ledger({ refundedCents: 1000n, pendingCents: 500n, amountCents: 308n })).pendingCents).toBe(808n);
  });

  it("never refund before capture or a disputed payment", () => {
    expect(() => reserveRefund(ledger({ paymentStatus: "AUTHORIZED" }))).toThrow(/void/);
    expect(() => reserveRefund(ledger({ openDispute: true }))).toThrow(/disputed/);
    expect(() => reserveRefund(ledger({ amountCents: 0n }))).toThrow(/positive/);
  });

  it("refund rows: UNKNOWN leaves only to a final provider outcome", () => {
    expect(transitionRefund("UNKNOWN", "SUCCEEDED")).toBe("SUCCEEDED");
    expect(() => transitionRefund("UNKNOWN", "SUBMITTED")).toThrow(/not allowed/); // no blind re-send
    expect(() => transitionRefund("REQUESTED", "SUBMITTED")).toThrow(/not allowed/); // approval first
  });
});
