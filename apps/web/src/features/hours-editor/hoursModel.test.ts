import { describe, expect, it } from "vitest";
import { addMinutes, checkHours, copyDay, isOvernight, sameHours, span, type Weekly } from "./hoursModel.ts";

const w = (weekday: number, opens_at: string, closes_at: string, service: Weekly["service"] = "ALL"): Weekly => ({ weekday, opens_at, closes_at, service });

describe("hours model", () => {
  it("treats a window closing at or before opening as overnight", () => {
    expect(isOvernight(w(5, "22:00", "02:00"))).toBe(true);
    expect(span(w(5, "22:00", "02:00"))).toEqual([1320, 1560]);
    expect(isOvernight(w(5, "11:00", "21:30"))).toBe(false);
  });
  it("copies one day's windows over the target days only", () => {
    const out = copyDay([w(1, "11:00", "14:00"), w(1, "17:00", "21:00"), w(6, "10:00", "23:00")], 1, [2, 3, 4, 5]);
    expect(out.filter((x) => x.weekday === 3)).toHaveLength(2);
    expect(out.filter((x) => x.weekday === 6)).toHaveLength(1);
  });
  it("flags overlaps and identical open/close, but allows split shifts and separate services", () => {
    expect(checkHours({ weekly: [w(1, "11:00", "14:00"), w(1, "13:00", "20:00")], overrides: [] })).toEqual([{ code: "overlap", weekday: 1 }]);
    expect(checkHours({ weekly: [w(2, "11:00", "11:00")], overrides: [] })).toEqual([{ code: "sameTimes", weekday: 2 }]);
    expect(checkHours({ weekly: [w(1, "11:00", "14:00"), w(1, "17:00", "21:00")], overrides: [] })).toEqual([]);
    expect(checkHours({ weekly: [w(1, "11:00", "21:00", "PICKUP"), w(1, "17:00", "21:00", "DELIVERY")], overrides: [] })).toEqual([]);
  });
  it("needs one window and complete, unique special hours", () => {
    expect(checkHours({ weekly: [], overrides: [] })).toEqual([{ code: "needOne" }]);
    const o = { date: "2026-12-25", closed: false, opens_at: null, closes_at: null, note: null };
    expect(checkHours({ weekly: [w(1, "09:00", "17:00")], overrides: [o, { ...o, closed: true }] })).toEqual([
      { code: "specialTimes", date: "2026-12-25" }, { code: "duplicateDate", date: "2026-12-25" },
    ]);
  });
  it("adds minutes across midnight", () => {
    expect(addMinutes("22:00", 120)).toBe("00:00");
    expect(addMinutes("11:30", 45)).toBe("12:15");
  });
  it("compares regardless of order", () => {
    expect(sameHours({ weekly: [w(1, "09:00", "17:00"), w(2, "09:00", "17:00")], overrides: [] },
      { weekly: [w(2, "09:00", "17:00"), w(1, "09:00", "17:00")], overrides: [] })).toBe(true);
  });
});
