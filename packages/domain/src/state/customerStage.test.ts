import { describe, expect, it } from "vitest";
import { chargedState, customerMayCancel, customerStage, type OrderDimensions } from "./customerStage.ts";

const base: OrderDimensions = { status: "PLACED", fulfillment: "PICKUP", payment: "AUTHORIZED", refund: "NONE" };
const at = (p: Partial<OrderDimensions>): OrderDimensions => ({ ...base, ...p });

describe("customerStage (06 §5.10)", () => {
  it.each([
    [at({}), "WAITING_FOR_RESTAURANT"],
    [at({ status: "ACCEPTED", payment: "CAPTURED" }), "PREPARING"],
    [at({ status: "PREPARING", payment: "CAPTURED" }), "PREPARING"],
    [at({ status: "READY", payment: "CAPTURED" }), "READY_FOR_PICKUP"],
    [at({ status: "READY", fulfillment: "DELIVERY", payment: "CAPTURED" }), "COURIER_ON_THE_WAY_TO_RESTAURANT"],
    [at({ status: "OUT_FOR_DELIVERY", fulfillment: "DELIVERY", payment: "CAPTURED" }), "OUT_FOR_DELIVERY"],
    [at({ status: "DELIVERY_FAILED", fulfillment: "DELIVERY", payment: "CAPTURED" }), "OUT_FOR_DELIVERY"],
    [at({ status: "DELIVERED", fulfillment: "DELIVERY", payment: "CAPTURED" }), "DELIVERED"],
    [at({ status: "COMPLETED", payment: "CAPTURED" }), "COMPLETED"],
    [at({ status: "CANCELED", payment: "VOIDED" }), "CANCELED"],
    [at({ status: "REJECTED", payment: "VOIDED" }), "CANCELED"],
    [at({ status: "EXPIRED", payment: "VOID_PENDING" }), "CANCELED"],
    [at({ status: "CANCELED", payment: "CAPTURED", refund: "FULL" }), "REFUNDED"],
    [at({ status: "ACCEPTED", payment: "CAPTURE_FAILED" }), "PAYMENT_ISSUE"],
  ] as const)("%o → %s", (o, stage) => expect(customerStage(o)).toBe(stage));
});

describe("chargedState", () => {
  it.each([
    ["AUTHORIZED", "NONE", "AUTHORIZED_HOLD"], ["CAPTURE_PENDING", "NONE", "AUTHORIZED_HOLD"], ["UNKNOWN", "NONE", "AUTHORIZED_HOLD"],
    ["VOID_PENDING", "NONE", "AUTHORIZED_HOLD"], ["VOIDED", "NONE", "NOT_CHARGED"], ["CAPTURE_FAILED", "NONE", "NOT_CHARGED"],
    ["CAPTURED", "NONE", "CHARGED"], ["CAPTURED", "PENDING", "CHARGED"], ["CAPTURED", "PARTIAL", "PARTIALLY_REFUNDED"], ["CAPTURED", "FULL", "REFUNDED"],
  ] as const)("%s + %s → %s", (payment, refund, charged) => expect(chargedState({ payment, refund })).toBe(charged));
});

describe("customerMayCancel (ADR-007)", () => {
  it("only before acceptance with an intact hold", () => {
    expect(customerMayCancel(base)).toBe(true);
    expect(customerMayCancel(at({ payment: "UNKNOWN" }))).toBe(false);
    expect(customerMayCancel(at({ status: "ACCEPTED", payment: "CAPTURED" }))).toBe(false);
  });
});
