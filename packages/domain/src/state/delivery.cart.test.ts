import { describe, expect, it } from "vitest";
import { closeCart, convertCart, lockCart, nextCartRevision, quoteMatchesCart, unlockCart } from "./cart.ts";
import { completeCheckout, startPayment, supersedeCheckout } from "./checkout.ts";
import { applyDeliveryEvent, isActiveDelivery } from "./delivery.ts";
import { maySubmitToPos, transitionPos } from "./pos.ts";

describe("delivery events (specs/01 §4.5)", () => {
  it("EC-124: late events never move a delivery backwards", () => {
    expect(applyDeliveryEvent("PICKED_UP", "ASSIGNED")).toEqual({ applied: false, status: "PICKED_UP", ignored: "STALE" });
    expect(applyDeliveryEvent("ASSIGNED", "PICKED_UP")).toEqual({ applied: true, status: "PICKED_UP" }); // missed AT_PICKUP
  });

  it("terminal failures always apply; nothing applies after a terminal state", () => {
    expect(applyDeliveryEvent("AT_DROPOFF", "FAILED")).toEqual({ applied: true, status: "FAILED" });
    expect(applyDeliveryEvent("CANCELED", "DELIVERED")).toMatchObject({ applied: false, ignored: "AFTER_TERMINAL" });
    expect(applyDeliveryEvent("DELIVERED", "DELIVERED")).toMatchObject({ applied: false, ignored: "DUPLICATE" });
  });

  it("RETURNED needs the food picked up; UNKNOWN takes whatever the provider reports", () => {
    expect(applyDeliveryEvent("ASSIGNED", "RETURNED").applied).toBe(false);
    expect(applyDeliveryEvent("UNKNOWN", "ASSIGNED")).toEqual({ applied: true, status: "ASSIGNED" });
  });

  it("invariant 6 helper: only non-terminal attempts are active", () => {
    expect(isActiveDelivery("AT_PICKUP")).toBe(true);
    expect(isActiveDelivery("UNKNOWN")).toBe(true);
    expect(isActiveDelivery("RETURNED")).toBe(false);
  });
});

describe("POS (specs/01 §4.4)", () => {
  it("never re-submits while UNKNOWN; FAILED alerts the merchant", () => {
    expect(maySubmitToPos("PENDING")).toBe(true);
    expect(maySubmitToPos("UNKNOWN")).toBe(false);
    expect(transitionPos("UNKNOWN", "FAILED").effects).toEqual(["OPEN_EXCEPTION", "ALERT_MERCHANT"]);
    expect(() => transitionPos("NOT_REQUIRED", "PENDING")).toThrow(/not allowed/);
  });
});

describe("cart (specs/01 §4.6)", () => {
  it("edits only while OPEN, and each edit voids older quotes", () => {
    const rev = nextCartRevision("OPEN", 3);
    expect(rev).toBe(4);
    expect(quoteMatchesCart(3, rev)).toBe(false);
    expect(() => nextCartRevision("LOCKED", 4)).toThrow(/only OPEN/);
  });

  it("unlocks only after the checkout ended and no payment moved", () => {
    expect(unlockCart("LOCKED", "EXPIRED", null)).toBe("OPEN");
    expect(unlockCart("LOCKED", "SUPERSEDED", "requires_payment_method")).toBe("OPEN");
    expect(() => unlockCart("LOCKED", "AWAITING_PAYMENT", null)).toThrow(/checkout is AWAITING_PAYMENT/);
    expect(() => unlockCart("LOCKED", "ABANDONED", "requires_capture")).toThrow(/payment intent/);
  });

  it("invariant 1: a cart converts once; CONVERTED and closed carts never reopen", () => {
    const converted = convertCart(lockCart("OPEN"));
    expect(converted).toBe("CONVERTED");
    expect(() => convertCart(converted)).toThrow(/not allowed/);
    expect(() => lockCart(closeCart("OPEN", "EXPIRED"))).toThrow(/not allowed/);
  });
});

describe("checkout (specs/01 §4.7, invariant 3)", () => {
  const ok = { piStatus: "requires_capture", amountCents: 1693n, currency: "CAD", accountId: "acct_store" };
  const expected = { quoteTotalCents: 1693n, storeAccountId: "acct_store" };

  it("completes only on an authorization for exactly the quote total, CAD, on the store's account", () => {
    expect(completeCheckout(startPayment("OPEN"), ok, expected)).toBe("COMPLETED");
    for (const bad of [{ amountCents: 1692n }, { currency: "USD" }, { accountId: "acct_platform" }, { piStatus: "succeeded" }]) {
      expect(() => completeCheckout("AWAITING_PAYMENT", { ...ok, ...bad }, expected)).toThrow(/cannot complete/);
    }
  });

  it("cannot complete without a Stripe session, nor twice (invariant 2)", () => {
    expect(() => completeCheckout("OPEN", ok, expected)).toThrow(/not allowed/);
    expect(() => completeCheckout("COMPLETED", ok, expected)).toThrow(/not allowed/);
  });

  it("supersede with a live Stripe session requires expiring it first", () => {
    expect(() => supersedeCheckout("AWAITING_PAYMENT", false)).toThrow(/expire the Stripe session/);
    expect(supersedeCheckout("AWAITING_PAYMENT", true)).toBe("SUPERSEDED");
    expect(supersedeCheckout("OPEN", false)).toBe("SUPERSEDED");
  });
});
