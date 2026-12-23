import { describe, expect, it } from "vitest";
import { countDelta, percentDelta } from "./delta.ts";

describe("deltas", () => {
  it("signs percent change and treats tiny moves as flat", () => {
    expect(percentDelta(86, 74, "en-CA")).toEqual({ text: "+16%", direction: "up" });
    expect(percentDelta(52, 71, "en-CA")).toEqual({ text: "-27%", direction: "down" });
    expect(percentDelta(100, 100, "en-CA").direction).toBe("flat");
    expect(percentDelta(5, 0, "en-CA")).toEqual({ text: "—", direction: "flat" });
  });
  it("signs count change", () => {
    expect(countDelta(2, 1, "en-CA")).toEqual({ text: "+1", direction: "up" });
  });
});
