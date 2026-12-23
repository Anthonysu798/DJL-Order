import { describe, expect, it } from "vitest";
import { trackedOrder } from "./trackingFixture.ts";
import { isFinal, nextPollDelay, paymentKey, POLL_MS, trackingView, type Stage } from "./trackingModel.ts";

describe("trackingView: route position and copy per stage (07 UX-007)", () => {
  it.each([
    ["AWAITING_PAYMENT", "new"], ["WAITING_FOR_RESTAURANT", "new"], ["PREPARING", "preparing"],
    ["READY_FOR_PICKUP", "ready"], ["COMPLETED", "pickedUp"],
  ] as const)("pickup %s → %s", (stage, stop) => {
    const v = trackingView(trackedOrder({ stage }));
    expect(v.line).toBe("pickup");
    expect(v.stops).toEqual(["new", "preparing", "ready", "pickedUp"]);
    expect(v.current).toBe(stop);
    expect(v.ended).toBeNull();
  });
  it.each([
    ["COURIER_ON_THE_WAY_TO_RESTAURANT", "ready"], ["OUT_FOR_DELIVERY", "onTheWay"], ["DELIVERED", "delivered"], ["COMPLETED", "delivered"],
  ] as const)("delivery %s → %s", (stage, stop) => {
    const v = trackingView(trackedOrder({ stage, fulfillment: "DELIVERY" }));
    expect(v.stops).toHaveLength(5);
    expect(v.current).toBe(stop);
  });
  it("a completed delivery says delivered, not picked up", () => {
    expect(trackingView(trackedOrder({ stage: "COMPLETED", fulfillment: "DELIVERY" })).headline).toBe("COMPLETED_DELIVERY");
  });
  it("canceled before acceptance ends at New in red; after capture it ends at Preparing", () => {
    const early = trackingView(trackedOrder({ stage: "CANCELED", charged: "NOT_CHARGED", can_cancel: false }));
    expect(early).toMatchObject({ ended: "CANCELED", current: "new", payment: "notChargedEnded", canCancel: false });
    expect(trackingView(trackedOrder({ stage: "CANCELED", charged: "CHARGED" })).current).toBe("preparing");
  });
  it("refunds and payment problems leave the line too", () => {
    expect(trackingView(trackedOrder({ stage: "REFUNDED", charged: "REFUNDED" })).ended).toBe("REFUNDED");
    expect(trackingView(trackedOrder({ stage: "PAYMENT_ISSUE", charged: "NOT_CHARGED" })).ended).toBe("PAYMENT_ISSUE");
  });
  it("shows the pickup code only on a live pickup order that has one", () => {
    expect(trackingView(trackedOrder({ stage: "READY_FOR_PICKUP", pickup_code: "4821" })).showPickupCode).toBe(true);
    expect(trackingView(trackedOrder({ stage: "PREPARING" })).showPickupCode).toBe(false);
    expect(trackingView(trackedOrder({ stage: "COMPLETED", pickup_code: "4821" })).showPickupCode).toBe(false);
    expect(trackingView(trackedOrder({ stage: "OUT_FOR_DELIVERY", fulfillment: "DELIVERY", pickup_code: "4821" })).showPickupCode).toBe(false);
  });
  it("cancel follows the server's can_cancel flag and never shows on an ended order", () => {
    expect(trackingView(trackedOrder()).canCancel).toBe(true);
    expect(trackingView(trackedOrder({ stage: "PREPARING", can_cancel: false })).canCancel).toBe(false);
    expect(trackingView(trackedOrder({ stage: "CANCELED", can_cancel: true })).canCancel).toBe(false);
  });
});

describe("paymentKey: what the card hold means now", () => {
  it.each([
    ["WAITING_FOR_RESTAURANT", "AUTHORIZED_HOLD", "hold"], ["CANCELED", "AUTHORIZED_HOLD", "holdReleasing"],
    ["PAYMENT_ISSUE", "NOT_CHARGED", "notCharged"], ["CANCELED", "NOT_CHARGED", "notChargedEnded"],
    ["PREPARING", "CHARGED", "charged"], ["COMPLETED", "PARTIALLY_REFUNDED", "partiallyRefunded"], ["REFUNDED", "REFUNDED", "refunded"],
    ["CANCELED", "CHARGED", "refundComing"], ["CANCELED", "PARTIALLY_REFUNDED", "refundComing"],
  ] as const)("%s + %s → %s", (stage, charged, key) => expect(paymentKey({ stage, charged })).toBe(key));
});

describe("poll stop rules (05 §9.1: 15 s while not terminal)", () => {
  const live: Stage[] = ["AWAITING_PAYMENT", "WAITING_FOR_RESTAURANT", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "PAYMENT_ISSUE"];
  it.each(live)("keeps polling while %s", (stage) => {
    expect(nextPollDelay({ stage, charged: "AUTHORIZED_HOLD" }, false)).toBe(POLL_MS);
    expect(POLL_MS).toBe(15_000);
  });
  it.each(["COMPLETED", "DELIVERED", "REFUNDED"] as const)("stops once %s", (stage) => {
    expect(nextPollDelay({ stage, charged: "CHARGED" }, false)).toBeNull();
  });
  it("a canceled order keeps polling until the hold is released, then stops", () => {
    expect(isFinal({ stage: "CANCELED", charged: "AUTHORIZED_HOLD" })).toBe(false);
    expect(nextPollDelay({ stage: "CANCELED", charged: "NOT_CHARGED" }, false)).toBeNull();
  });
  it("a charged order that was canceled keeps polling until its refund is through", () => {
    expect(nextPollDelay({ stage: "CANCELED", charged: "CHARGED" }, false)).toBe(POLL_MS);
    expect(nextPollDelay({ stage: "CANCELED", charged: "PARTIALLY_REFUNDED" }, false)).toBe(POLL_MS);
    expect(nextPollDelay({ stage: "REFUNDED", charged: "REFUNDED" }, false)).toBeNull();
  });
  it("pauses while the tab is hidden, and polls (retries) when nothing has loaded yet", () => {
    expect(nextPollDelay({ stage: "PREPARING", charged: "CHARGED" }, true)).toBeNull();
    expect(nextPollDelay(null, false)).toBe(POLL_MS);
    expect(nextPollDelay(null, true)).toBeNull();
  });
});
