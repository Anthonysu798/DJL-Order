import { describe, expect, it } from "vitest";
import { modeFromSearch, withMode } from "./shopChoice.ts";

describe("pickup or delivery in an address", () => {
  it("reads only the two words the /search page uses", () => {
    expect(modeFromSearch("?mode=pickup")).toBe("PICKUP");
    expect(modeFromSearch("q=pho&mode=DELIVERY")).toBe("DELIVERY");
    expect(modeFromSearch(new URLSearchParams("mode=delivery"))).toBe("DELIVERY");
    expect(modeFromSearch("?mode=either")).toBeNull();
    expect(modeFromSearch("?q=mode%3Dpickup")).toBeNull();
    expect(modeFromSearch("")).toBeNull();
    expect(modeFromSearch(null)).toBeNull();
  });
  it("sets the mode on an address and keeps what else it says", () => {
    expect(withMode("/search", "PICKUP")).toBe("/search?mode=pickup");
    expect(withMode("/search?q=pho+bo&mode=pickup", "DELIVERY")).toBe("/search?q=pho+bo&mode=delivery");
    expect(withMode("/search?q=a%26b", "DELIVERY")).toBe("/search?q=a%26b&mode=delivery");
  });
});
