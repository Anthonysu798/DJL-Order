import { describe, expect, it } from "vitest";
import { hourPath, type HourPoint } from "./hourPath.ts";

const END = Date.UTC(2026, 11, 24, 12, 0, 0);
const point = (minutesAgo: number, value: number, interval_s = 60): HourPoint => ({ at: new Date(END - minutesAgo * 60_000).toISOString(), interval_s, value });

describe("the line of the last hour (09 §11a)", () => {
  it("places a sample by its time, so half an hour of samples covers half the width", () => {
    const { path, last } = hourPath([point(30, 10), point(29, 20), point(0, 0)], END);
    expect(path.startsWith("M60.0,15.0h0L61.9,4.0")).toBe(true);
    expect(last).toEqual({ x: 116, y: 26 });
  });

  it("leaves a gap where a sample was lost, and not for a timer that is a little late", () => {
    const starts = (points: HourPoint[]) => (hourPath(points, END).path.match(/M/g) ?? []).length;
    expect(starts([point(3, 1), point(1.9, 1), point(1, 1)])).toBe(1);
    expect(starts([point(4, 1), point(3, 1), point(1, 1)])).toBe(2);
  });

  it("starts at nothing: a steady figure is a level line at the top, no work a level line at the foot", () => {
    expect(hourPath([point(1, 180), point(0, 180)], END).path).toBe("M114.1,4.0h0L116.0,4.0");
    expect(hourPath([point(1, 0), point(0, 0)], END).path).toBe("M114.1,26.0h0L116.0,26.0");
  });

  it("keeps a sample stamped just after the list was read, or just over an hour ago, inside the picture", () => {
    const { path } = hourPath([point(61, 1), point(-0.1, 1)], END);
    expect(path).toBe("M4.0,4.0h0M116.0,4.0h0");
    expect(hourPath([], END)).toEqual({ path: "", last: null });
  });
});
