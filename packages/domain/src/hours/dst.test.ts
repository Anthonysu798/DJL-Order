// specs/02 §3 DST rules on both 2027 transition dates (Sun 2027-03-14 and Sun 2027-11-07, 02:00 local),
// for Toronto, Vancouver, Halifax, St. John's (−3:30) and Regina (no DST).
// Offsets come from the runtime's IANA data. Since tzdata 2026e, America/Vancouver stays on UTC−7 all year
// (BC permanent daylight time), so it is tested with Regina as a zone with no 2027 transition. If the
// tzdata changes again these tests fail on purpose: hours would silently move by an hour.
import { describe, expect, it } from "vitest";
import { closingTimeAfter, isOpenAt, localParts, nextOpening, type StoreSchedule, type WeeklyHoursRow } from "./index.ts";

const SPRING = "2027-03-14";
const FALL = "2027-11-07";
const SUN = 7;
const SAT = 6;

/** Instant whose wall clock reads date + hhmm under a UTC offset given in minutes. */
const at = (date: string, hhmm: string, offsetMinutes: number): Date =>
  new Date(Date.parse(`${date}T${hhmm}:00Z`) - offsetMinutes * 60_000);
const sched = (timeZone: string, weekly: WeeklyHoursRow[]): StoreSchedule => ({ timeZone, weekly, overrides: [] });
const row = (weekday: number, opensAt: string, closesAt: string): WeeklyHoursRow => ({ weekday, opensAt, closesAt, service: "ALL" });

const DST_ZONES = [
  { tz: "America/Toronto", std: -300, dst: -240 },
  { tz: "America/Halifax", std: -240, dst: -180 },
  { tz: "America/St_Johns", std: -210, dst: -150 },
] as const;

describe.each(DST_ZONES)("$tz spring forward 2027-03-14", ({ tz, std, dst }) => {
  const jump = at(SPRING, "02:00", std); // the clock reads 03:00 from this instant

  it("02:00–03:00 does not exist: 01:59 standard is followed by 03:00 daylight", () => {
    expect(localParts(new Date(jump.getTime() - 60_000), tz).minutes).toBe(119);
    expect(localParts(jump, tz)).toEqual({ date: SPRING, weekday: SUN, minutes: 180 });
  });

  it("CAT-006 + DST: a window touching the gap is shortened, never shifted", () => {
    const s = sched(tz, [row(SUN, "01:00", "03:30")]);
    expect(isOpenAt(s, at(SPRING, "01:30", std), "PICKUP")).toBe(true);
    expect(isOpenAt(s, jump, "PICKUP")).toBe(true);
    expect(closingTimeAfter(s, at(SPRING, "01:30", std), "PICKUP")).toEqual(at(SPRING, "03:30", dst));
  });

  it("an overnight window ending inside the gap closes at the jump", () => {
    const s = sched(tz, [row(SAT, "22:00", "02:30")]);
    expect(isOpenAt(s, at(SPRING, "01:59", std), "DELIVERY")).toBe(true);
    expect(isOpenAt(s, jump, "DELIVERY")).toBe(false);
    expect(closingTimeAfter(s, at("2027-03-13", "23:00", std), "DELIVERY")).toEqual(jump);
  });

  it("a window wholly inside the gap never opens that day", () => {
    const s = sched(tz, [row(SUN, "02:15", "02:45")]);
    expect(isOpenAt(s, jump, "PICKUP")).toBe(false);
    expect(nextOpening(s, at(SPRING, "00:00", std), "PICKUP")).toEqual(at("2027-03-21", "02:15", dst));
  });
});

describe.each(DST_ZONES)("$tz fall back 2027-11-07", ({ tz, std, dst }) => {
  const back = at(FALL, "01:00", std); // the clock returns from 01:59 daylight to 01:00 standard here
  const s = sched(tz, [row(SUN, "00:00", "01:30")]);

  it("01:00–02:00 happens twice", () => {
    expect(localParts(at(FALL, "01:15", dst), tz).minutes).toBe(75);
    expect(localParts(at(FALL, "01:15", std), tz).minutes).toBe(75);
    expect(at(FALL, "01:15", std).getTime() - at(FALL, "01:15", dst).getTime()).toBe(3_600_000);
  });

  it("CAT-007: hours 00:00–01:30 on fall-back night, the second 01:15 is open", () => {
    expect(isOpenAt(s, at(FALL, "01:15", dst), "PICKUP")).toBe(true);
    expect(isOpenAt(s, at(FALL, "01:15", std), "PICKUP")).toBe(true);
  });

  it("CAT-007: closed between the first 01:30 and the repeat of 01:00, then open until the second 01:30", () => {
    expect(isOpenAt(s, at(FALL, "01:45", dst), "PICKUP")).toBe(false);
    expect(closingTimeAfter(s, at(FALL, "01:15", dst), "PICKUP")).toEqual(at(FALL, "01:30", dst));
    expect(nextOpening(s, at(FALL, "01:45", dst), "PICKUP")).toEqual(back);
    expect(closingTimeAfter(s, back, "PICKUP")).toEqual(at(FALL, "01:30", std));
  });

  it("an overnight Saturday window to 03:00 stays open through the repeated hour", () => {
    const late = sched(tz, [row(SAT, "22:00", "03:00")]);
    expect(isOpenAt(late, at(FALL, "01:30", dst), "DELIVERY")).toBe(true);
    expect(isOpenAt(late, at(FALL, "01:30", std), "DELIVERY")).toBe(true);
    expect(closingTimeAfter(late, at("2027-11-06", "23:00", dst), "DELIVERY")).toEqual(at(FALL, "03:00", std));
  });
});

const FIXED_ZONES = [
  { tz: "America/Regina", offset: -360 },
  { tz: "America/Vancouver", offset: -420 },
] as const;

describe.each(FIXED_ZONES)("$tz has no 2027 transition", ({ tz, offset }) => {
  it.each([SPRING, FALL])("%s: offset is unchanged and 02:30 exists once", (date) => {
    expect(localParts(at(date, "02:30", offset), tz)).toEqual({ date, weekday: SUN, minutes: 150 });
    expect(localParts(at(date, "01:59", offset), tz).minutes).toBe(119);
    expect(localParts(at(date, "12:00", offset), tz).minutes).toBe(720);
  });

  it("EC-006: spring date: an overnight window ending 02:30 closes at 02:30 local", () => {
    const s = sched(tz, [row(SAT, "22:00", "02:30")]);
    expect(closingTimeAfter(s, at("2027-03-13", "23:00", offset), "PICKUP")).toEqual(at(SPRING, "02:30", offset));
  });

  it("CAT-007 (no DST): 01:15 happens once; 00:00–01:30 closes at 01:30 and reopens a week later", () => {
    const s = sched(tz, [row(SUN, "00:00", "01:30")]);
    expect(isOpenAt(s, at(FALL, "01:15", offset), "PICKUP")).toBe(true);
    expect(isOpenAt(s, at(FALL, "01:45", offset), "PICKUP")).toBe(false);
    expect(closingTimeAfter(s, at(FALL, "01:15", offset), "PICKUP")).toEqual(at(FALL, "01:30", offset));
    expect(nextOpening(s, at(FALL, "01:45", offset), "PICKUP")).toEqual(at("2027-11-14", "00:00", offset));
  });
});
