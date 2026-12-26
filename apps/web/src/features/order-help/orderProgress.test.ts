import { describe, expect, it } from "vitest";
import { orderProgress } from "./orderProgress.ts";

describe("the order's progress beside a help conversation", () => {
  it("shows a pickup as four steps and a delivery as five", () => {
    expect(orderProgress({ stage: "PREPARING", fulfillment: "PICKUP" })).toEqual({ label: "PREPARING", look: "ok", segments: ["d", "n", "", ""], step: 2 });
    expect(orderProgress({ stage: "OUT_FOR_DELIVERY", fulfillment: "DELIVERY" })).toEqual({ label: "OUT_FOR_DELIVERY", look: "ok", segments: ["d", "d", "d", "n", ""], step: 4 });
    expect(orderProgress({ stage: "WAITING_FOR_RESTAURANT", fulfillment: "DELIVERY" }).segments).toEqual(["n", "", "", "", ""]);
  });
  it("fills every step once the order arrived, and calls a finished delivery delivered", () => {
    expect(orderProgress({ stage: "COMPLETED", fulfillment: "PICKUP" })).toEqual({ label: "COMPLETED", look: "ok", segments: ["d", "d", "d", "d"], step: 4 });
    expect(orderProgress({ stage: "COMPLETED", fulfillment: "DELIVERY" })).toMatchObject({ label: "DELIVERED", segments: ["d", "d", "d", "d", "d"], step: 5 });
    expect(orderProgress({ stage: "DELIVERED", fulfillment: "DELIVERY" }).step).toBe(5);
  });
  it("draws no steps for an order that left the line", () => {
    expect(orderProgress({ stage: "CANCELED", fulfillment: "PICKUP" })).toEqual({ label: "CANCELED", look: "g", segments: null, step: 0 });
    expect(orderProgress({ stage: "REFUNDED", fulfillment: "DELIVERY" }).look).toBe("g");
    expect(orderProgress({ stage: "PAYMENT_ISSUE", fulfillment: "DELIVERY" })).toMatchObject({ look: "r", segments: null });
  });
});
