import { describe, expect, it } from "vitest";
import { transitionOrder, type TransitionRequest } from "./orderTransitions.ts";

const t0 = new Date("2026-12-21T18:00:00Z");
const deadline = new Date("2026-12-21T18:03:00Z");
const req = (over: Partial<TransitionRequest>): TransitionRequest => ({
  from: "PLACED", to: "ACCEPTED", actor: "MERCHANT", fulfillment: "DELIVERY", now: t0, acceptDeadlineAt: deadline, paymentAuthorized: true, ...over,
});

describe("order state machine (specs/01 §4.1)", () => {
  it("accept captures payment (ADR-007)", () => {
    expect(transitionOrder(req({})).effects).toContain("CAPTURE_PAYMENT");
  });

  it("reject, expire and customer cancel before accept all void", () => {
    expect(transitionOrder(req({ to: "REJECTED", reason: "Sold out" })).effects).toContain("VOID_PAYMENT");
    expect(transitionOrder(req({ to: "EXPIRED", actor: "SYSTEM", now: deadline })).effects).toContain("VOID_PAYMENT");
    expect(transitionOrder(req({ to: "CANCELED", actor: "CUSTOMER" })).effects).toContain("VOID_PAYMENT");
  });

  it("late accept after the deadline is refused", () => {
    expect(() => transitionOrder(req({ now: deadline }))).toThrow(/deadline has passed/);
  });

  it("accept without authorized payment is refused", () => {
    expect(() => transitionOrder(req({ paymentAuthorized: false }))).toThrow(/not authorized/);
  });

  it("expire before the deadline is refused", () => {
    expect(() => transitionOrder(req({ to: "EXPIRED", actor: "SYSTEM" }))).toThrow(/not reached/);
  });

  it("reject needs a reason", () => {
    expect(() => transitionOrder(req({ to: "REJECTED", reason: "  " }))).toThrow(/reason/);
  });

  it("customer cannot cancel after accept; support can, with a refund decision", () => {
    expect(() => transitionOrder(req({ from: "ACCEPTED", to: "CANCELED", actor: "CUSTOMER" }))).toThrow(/not allowed/);
    const r = transitionOrder(req({ from: "ACCEPTED", to: "CANCELED", actor: "SUPPORT", reason: "Kitchen fire" }));
    expect(r.effects).toContain("REFUND_DECISION_REQUIRED");
  });

  it("EC-126: courier pickup from ACCEPTED skips READY", () => {
    expect(transitionOrder(req({ from: "ACCEPTED", to: "OUT_FOR_DELIVERY", actor: "COURIER" })).status).toBe("OUT_FOR_DELIVERY");
  });

  it("pickup orders cannot go out for delivery; delivery orders cannot complete from READY", () => {
    expect(() => transitionOrder(req({ from: "READY", to: "OUT_FOR_DELIVERY", actor: "COURIER", fulfillment: "PICKUP" }))).toThrow(/delivery orders only/);
    expect(() => transitionOrder(req({ from: "READY", to: "COMPLETED", actor: "MERCHANT" }))).toThrow(/pickup orders only/);
  });

  it("terminal states have no exits", () => {
    for (const from of ["COMPLETED", "REJECTED", "EXPIRED", "CANCELED"] as const) {
      expect(() => transitionOrder(req({ from, to: "ACCEPTED" }))).toThrow(/not allowed/);
    }
  });
});
