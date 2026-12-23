import { describe, expect, it } from "vitest";
import { classifyLateness, type OrderTimes } from "./index.ts";

const at = (min: number) => new Date(Date.UTC(2027, 0, 15, 17, min));
/** Promised ready at :20, at the door at :40. */
const base: OrderTimes = {
  fulfillment: "DELIVERY", ownDriver: false, promisedReadyAt: at(20), readyAt: at(20), promisedDropoffAt: at(40),
  arrivedPickupAt: at(20), pickedUpAt: at(22), deliveredAt: at(41),
};

describe("classifyLateness (05 §7.3)", () => {
  it("DLV-021: food 12 minutes late with the courier on time points to the restaurant", () => {
    expect(classifyLateness({ ...base, readyAt: at(32), pickedUpAt: at(33), deliveredAt: at(52) })).toEqual({ minutes: 12, attribution: "MERCHANT" });
  });
  it("DLV-021: missing times are UNKNOWN, never a guess", () => {
    expect(classifyLateness({ ...base, deliveredAt: null })).toEqual({ minutes: null, attribution: "UNKNOWN" });
    expect(classifyLateness({ ...base, readyAt: at(32), arrivedPickupAt: null, deliveredAt: at(52) })).toEqual({ minutes: 12, attribution: "UNKNOWN" });
  });
  it("a courier who came late or rode slowly points to the courier; both late is UNKNOWN", () => {
    expect(classifyLateness({ ...base, arrivedPickupAt: at(31), pickedUpAt: at(32), deliveredAt: at(51) }).attribution).toBe("COURIER");
    expect(classifyLateness({ ...base, deliveredAt: at(53) }).attribution).toBe("COURIER");
    expect(classifyLateness({ ...base, readyAt: at(30), arrivedPickupAt: at(35), pickedUpAt: at(36), deliveredAt: at(56) }).attribution).toBe("UNKNOWN");
  });
  it("up to five minutes past the promise is on time", () => {
    expect(classifyLateness({ ...base, deliveredAt: at(45) })).toEqual({ minutes: 0, attribution: null });
  });
  it("pickup counts from when the food was ready; a restaurant's own driver is the restaurant", () => {
    expect(classifyLateness({ ...base, fulfillment: "PICKUP", readyAt: at(28) })).toEqual({ minutes: 8, attribution: "MERCHANT" });
    expect(classifyLateness({ ...base, ownDriver: true, readyAt: null, deliveredAt: at(55) })).toEqual({ minutes: 15, attribution: "MERCHANT" });
  });
});
