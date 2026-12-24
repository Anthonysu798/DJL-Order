import { describe, expect, it } from "vitest";
import { ok, samplePay, toolError } from "../samples/index.ts";
import { readPayAnswer } from "./payAnswer.ts";

const err = (code: string) => toolError(code, "x");

describe("reading an answer of pay_with_saved_method", () => {
  it("an order is placed only when the answer names one", () => {
    expect(readPayAnswer(samplePay.placed, "sent")).toMatchObject({ kind: "placed", shortCode: "M-4821", charged: "AUTHORIZED_HOLD", totalCents: 4067 });
    expect(readPayAnswer(ok({ state: "PLACED", charged: "AUTHORIZED_HOLD", total_cents: 1, message: "" }), "sent")).toBe("silent");
    expect(readPayAnswer(ok({ hello: 1 }), "nothing")).toBe("silent");
  });

  it("declined, bank check and not sent lead to the payment page", () => {
    expect([samplePay.declined, samplePay.bankCheck, samplePay.notSent].map((a) => readPayAnswer(a, "sent"))).toEqual(
      ["DECLINED", "BANK_CHECK", "NOT_SENT"].map((reason) => ({ kind: "page", reason })));
  });

  it.each([
    ["QUOTE_EXPIRED", "expired"], ["CONFIRMATION_REQUIRED", "expired"], ["QUOTE_MISMATCH", "changed"], ["ITEM_UNAVAILABLE", "gone"], ["STORE_PAUSED", "store"],
  ])("%s before anything was sent: %s", (code, reason) => {
    expect(readPayAnswer(err(code), "nothing")).toEqual({ kind: "refused", reason, code });
  });

  it("once the server confirmed a payment, no error can say that nothing happened", () => {
    for (const code of ["QUOTE_EXPIRED", "CONFIRMATION_REQUIRED", "CART_LOCKED", "REQUIRES_CHECKOUT_PAGE", "HOST_CANNOT_CALL", "toString"]) expect(readPayAnswer(err(code), "sent")).toBe("silent");
  });

  it("after a call without an answer, only refusals made with the code in hand count", () => {
    for (const code of ["CONFIRMATION_REQUIRED", "NOT_FOUND", "ACCOUNT_LINK_REQUIRED", "HOST_CANNOT_CALL"]) expect(readPayAnswer(err(code), "maybe")).toBe("silent");
    expect(readPayAnswer(err("QUOTE_EXPIRED"), "maybe")).toMatchObject({ reason: "expired" });
  });

  it("our own trouble is asked about again; an unknown code is never read as a refusal", () => {
    for (const code of ["INTERNAL", "RETRYABLE", "RATE_LIMITED"]) expect(readPayAnswer(err(code), "nothing")).toBe("again");
    for (const code of ["HOST_CALL_FAILED", "UNKNOWN", "constructor"]) expect(readPayAnswer(err(code), "nothing")).toBe("silent");
  });
});
