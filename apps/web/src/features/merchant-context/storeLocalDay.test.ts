import { describe, expect, it } from "vitest";
import { storeLocalDay } from "./storeLocalDay.ts";

describe("storeLocalDay", () => {
  it("uses the store's zone, not UTC", () => {
    // 02:30 UTC Monday is still Sunday evening on the west coast.
    expect(storeLocalDay(new Date("2026-12-21T02:30:00Z"), "America/Vancouver")).toEqual({ date: "2026-12-20", weekday: 7 });
    expect(storeLocalDay(new Date("2026-12-21T06:30:00Z"), "America/Toronto")).toEqual({ date: "2026-12-21", weekday: 1 });
  });
});
