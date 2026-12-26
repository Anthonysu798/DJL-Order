import { describe, expect, it } from "vitest";
import { stageLook, stepStates } from "./stageLook.ts";
import { trackedOrder } from "./trackingFixture.ts";
import { DELIVERY_STOPS, PICKUP_STOPS, trackingView, type TrackedOrder } from "./trackingModel.ts";

const look = (over: Partial<TrackedOrder>) => { const order = trackedOrder(over); return stageLook(order, trackingView(order)); };
const steps = (over: Partial<TrackedOrder>) => {
  const order = trackedOrder(over);
  const view = trackingView(order);
  return stepStates(view.stops, view.current, view.ended !== null, order.stage === "COMPLETED" || order.stage === "DELIVERED");
};

describe("stageLook", () => {
  it("a moving order pulses and has its picture", () => {
    expect(look({})).toEqual({ pill: "WAITING_FOR_RESTAURANT", tone: "live", art: "ticket" });
    expect(look({ stage: "PREPARING" })).toEqual({ pill: "PREPARING", tone: "live", art: "cooking" });
    expect(look({ stage: "OUT_FOR_DELIVERY", fulfillment: "DELIVERY" })).toEqual({ pill: "OUT_FOR_DELIVERY", tone: "live", art: "scooter" });
  });
  it("ready and finished orders are calm and green", () => {
    expect(look({ stage: "READY_FOR_PICKUP" })).toEqual({ pill: "READY_FOR_PICKUP", tone: "ok", art: "bag" });
    expect(look({ stage: "COMPLETED", charged: "CHARGED" })).toEqual({ pill: "COMPLETED", tone: "ok", art: "handoff" });
    expect(look({ stage: "COMPLETED", fulfillment: "DELIVERY", charged: "CHARGED" }).pill).toBe("COMPLETED_DELIVERY");
  });
  it("an order that ended early is red and has no picture", () => {
    expect(look({ stage: "CANCELED", charged: "NOT_CHARGED" })).toEqual({ pill: "CANCELED", tone: "bad", art: null });
    expect(look({ stage: "PAYMENT_ISSUE" })).toEqual({ pill: "PAYMENT_ISSUE", tone: "bad", art: null });
  });
  it("EC-121: no courier found waits for the customer, whatever the stage says", () => {
    expect(look({ fulfillment: "DELIVERY", stage: "COURIER_ON_THE_WAY_TO_RESTAURANT", no_courier: true })).toEqual({ pill: "noCourier", tone: "idle", art: null });
  });
  it("DLV-017: the restaurant's own driver is never called a courier", () => {
    const own = { fulfillment: "DELIVERY", delivered_by: "RESTAURANT", stage: "COURIER_ON_THE_WAY_TO_RESTAURANT" } as const;
    expect(look(own).pill).toBe("driverReady");
    expect(look({ ...own, delivered_by: "COURIER" }).pill).toBe("COURIER_ON_THE_WAY_TO_RESTAURANT");
  });
});

describe("stepStates", () => {
  it("marks what is behind, where the order is, and the stretch ahead", () => {
    expect(steps({})).toEqual(["now", "next", "todo", "todo"]);
    expect(steps({ stage: "PREPARING" })).toEqual(["done", "now", "next", "todo"]);
    expect(steps({ stage: "OUT_FOR_DELIVERY", fulfillment: "DELIVERY" })).toEqual(["done", "done", "done", "now", "next"]);
  });
  it("an order that arrived has every stop done", () => {
    expect(steps({ stage: "COMPLETED", charged: "CHARGED" })).toEqual(PICKUP_STOPS.map(() => "done"));
    expect(steps({ stage: "DELIVERED", fulfillment: "DELIVERY", charged: "CHARGED" })).toEqual(DELIVERY_STOPS.map(() => "done"));
  });
  it("an order that ended early stops where it was, and nothing moves after it", () => {
    expect(steps({ stage: "CANCELED", charged: "NOT_CHARGED" })).toEqual(["end", "todo", "todo", "todo"]);
    expect(steps({ stage: "REFUNDED", charged: "REFUNDED" })).toEqual(["done", "end", "todo", "todo"]);
  });
});
