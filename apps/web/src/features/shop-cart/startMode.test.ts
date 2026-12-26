import { describe, expect, it } from "vitest";
import { startMode } from "./useAddToCart.ts";

describe("a new cart", () => {
  it("starts with the top bar's choice, when the restaurant offers it", () => {
    expect(startMode({ modes: ["PICKUP", "DELIVERY"], prefer: "DELIVERY" })).toBe("DELIVERY");
    expect(startMode({ modes: ["PICKUP", "DELIVERY"], prefer: "PICKUP" })).toBe("PICKUP");
  });
  it("falls back to what the restaurant does offer", () => {
    expect(startMode({ modes: ["PICKUP"], prefer: "DELIVERY" })).toBe("PICKUP");
    expect(startMode({ modes: ["DELIVERY"], prefer: "PICKUP" })).toBe("DELIVERY");
    expect(startMode({ modes: ["PICKUP", "DELIVERY"] })).toBe("PICKUP");
  });
});
