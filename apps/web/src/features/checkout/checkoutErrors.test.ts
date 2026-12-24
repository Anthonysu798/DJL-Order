import { describe, expect, it } from "vitest";
import { endedProblem, loadProblem, payProblem, reviewProblem } from "./checkoutErrors.ts";

describe("loadProblem", () => {
  it("EC-061: says a used link was used; unknown and cookie-less links read the same", () => {
    expect(loadProblem("CHECKOUT_LINK_USED", 409)).toBe("link-used");
    expect(loadProblem("NOT_FOUND", 404)).toBe("link-invalid");
    expect(loadProblem("UNAUTHENTICATED", 401)).toBe("link-invalid");
    expect(loadProblem("CHECKOUT_EXPIRED", 409)).toBe("expired");
    expect(loadProblem("OFFLINE", 0)).toBe("offline");
    expect(loadProblem("INTERNAL", 500)).toBe("error");
  });
});

describe("payProblem (CHK-005, CHK-006)", () => {
  it("gives store-specific copy and a support code only where useful", () => {
    expect(payProblem("STORE_PAUSED", 422)).toEqual({ kind: "message", key: "checkout.errors.STORE_PAUSED", supportCode: false });
    expect(payProblem("PAYMENT_MISMATCH", 422)).toEqual({ kind: "message", key: "checkout.errors.PAYMENT_MISMATCH", supportCode: true });
    expect(payProblem("RATE_LIMITED", 429).kind).toBe("message");
    expect(payProblem("MERCHANT_PAYMENTS_UNAVAILABLE", 503)).toMatchObject({ key: "checkout.errors.MERCHANT_PAYMENTS_UNAVAILABLE" });
  });
  it("a restaurant that isn't open for orders here has its own words, and nothing to try again", () => {
    expect(payProblem("ORDERING_PAUSED", 422)).toEqual({ kind: "not-selling", key: "checkout.errors.ORDERING_PAUSED" });
  });
  it("routes expiry, offline and lost sessions to their own states", () => {
    expect(payProblem("QUOTE_EXPIRED", 409).kind).toBe("quote-expired");
    expect(payProblem("CHECKOUT_EXPIRED", 409).kind).toBe("checkout-expired");
    expect(payProblem("OFFLINE", 0).kind).toBe("offline");
    expect(payProblem("UNAUTHENTICATED", 401).kind).toBe("link-invalid");
    expect(payProblem("WHATEVER", 500)).toEqual({ kind: "message", key: "checkout.errors.generic", supportCode: true });
  });
});

describe("endedProblem", () => {
  it("EC-243: says the restaurant can't take the order only when the server says so, not for one closed in another tab", () => {
    expect(endedProblem({ status: "ABANDONED", not_taken: true })).toBe("not-taken");
    expect(endedProblem({ status: "ABANDONED" })).toBe("closed");
    expect(endedProblem({ status: "EXPIRED" })).toBe("expired");
    expect(endedProblem({ status: "AWAITING_PAYMENT" })).toBeNull();
  });
});

describe("reviewProblem", () => {
  it("only blocks reviews that can no longer be paid", () => {
    expect(reviewProblem("OPEN")).toBeNull();
    expect(reviewProblem("AWAITING_PAYMENT")).toBeNull();
    expect(reviewProblem("EXPIRED")).toBe("expired");
    expect(reviewProblem("ABANDONED")).toBe("closed");
    expect(reviewProblem("SUPERSEDED")).toBe("closed");
  });
});
