import { describe, expect, it } from "vitest";
import { compactTick, linearScale, niceTicks } from "./scale.ts";

describe("scales", () => {
  it("nice ticks land on 1/2/2.5/5 steps and cover the max", () => {
    expect(niceTicks(37)).toEqual([0, 10, 20, 30, 40]);
    expect(niceTicks(9)).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(niceTicks(0)).toEqual([0, 1]);
    expect(niceTicks(1234).at(-1)).toBeGreaterThanOrEqual(1234);
  });
  it("maps 0 to the baseline and the top tick to the top of the range", () => {
    const y = linearScale(37, [180, 10]);
    expect(y(0)).toBe(180);
    expect(y(40)).toBe(10);
  });
  it("compacts ticks only at 10,000 and above", () => {
    expect(compactTick(9500, "en-CA")).toBe("9,500");
    expect(compactTick(12000, "en-CA")).toBe("12K");
  });
});
