// Wall-clock ↔ instant conversion edge cases behind specs/02 §3 DST rules.
import { describe, expect, it } from "vitest";
import { addDays, offsetAt, offsetChanges, wallOccurrences, wallToInstant, weekdayOf } from "./zone.ts";

const TZ = "America/Toronto";

describe("zone conversion", () => {
  it("a wall time inside the spring-forward gap maps to the jump instant", () => {
    expect(wallToInstant("2027-03-14", 150, TZ)).toEqual(new Date("2027-03-14T07:00:00Z"));
    expect(wallOccurrences("2027-03-14", 150, TZ)).toEqual([]);
  });

  it("a repeated fall-back wall time has two occurrences; wallToInstant picks the first", () => {
    const both = wallOccurrences("2027-11-07", 75, TZ);
    expect(both.map((t) => new Date(t).toISOString())).toEqual(["2027-11-07T05:15:00.000Z", "2027-11-07T06:15:00.000Z"]);
    expect(wallToInstant("2027-11-07", 75, TZ)).toEqual(new Date("2027-11-07T05:15:00Z"));
  });

  it("finds offset changes to the minute, including St. John's half-hour offset", () => {
    expect(offsetChanges(Date.parse("2027-03-13T00:00:00Z"), Date.parse("2027-03-16T00:00:00Z"), TZ)).toEqual([Date.parse("2027-03-14T07:00:00Z")]);
    expect(offsetChanges(Date.parse("2027-11-06T00:00:00Z"), Date.parse("2027-11-08T00:00:00Z"), "America/St_Johns")).toEqual([Date.parse("2027-11-07T04:30:00Z")]);
    expect(offsetAt(Date.parse("2027-01-01T00:00:00Z"), "America/St_Johns")).toBe(-210 * 60_000);
  });

  it("calendar helpers cross month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(weekdayOf("2026-12-25")).toBe(5);
    expect(weekdayOf("2027-11-07")).toBe(7);
  });
});
