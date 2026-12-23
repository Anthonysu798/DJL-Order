import { describe, expect, it } from "vitest";
import { routeFor } from "./route.ts";

const states = (stage: Parameters<typeof routeFor>[0]["stage"], fulfillment: "PICKUP" | "DELIVERY") =>
  routeFor({ stage, fulfillment }).map((s) => `${s.key}:${s.state}`);

describe("route strip", () => {
  it("pickup: preparing is the current stop", () => {
    expect(states("PREPARING", "PICKUP")).toEqual(["sent:done", "preparing:current", "ready:ahead", "pickedUp:ahead"]);
  });
  it("awaiting payment sits before the first stop", () => {
    expect(states("AWAITING_PAYMENT", "PICKUP").every((s) => s.endsWith(":ahead"))).toBe(true);
  });
  it("delivery runs to the end when delivered", () => {
    expect(states("DELIVERED", "DELIVERY")).toEqual(["sent:done", "preparing:done", "ready:done", "onTheWay:done", "delivered:done"]);
    expect(states("OUT_FOR_DELIVERY", "DELIVERY")[3]).toBe("onTheWay:current");
  });
  it("a completed pickup is fully done", () => {
    expect(states("COMPLETED", "PICKUP").every((s) => s.endsWith(":done"))).toBe(true);
  });
  it("canceled orders end at a red stop", () => {
    expect(states("CANCELED", "PICKUP")[0]).toBe("sent:stopped");
  });
});
