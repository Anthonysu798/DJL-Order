// specs/02 §3–4: weekly hours, overrides, service filter, cutoff, category windows, end of service day.
import { describe, expect, it } from "vitest";
import { DomainError } from "../errors.ts";
import {
  asapCutoff, closingTimeAfter, endOfServiceDay, isOpenAt, isWithinWindows, localParts, nextOpening,
  type HoursOverride, type StoreSchedule, type WeeklyHoursRow,
} from "./index.ts";

const TZ = "America/Toronto";
/** Toronto wall time in winter (EST, UTC−5). */
const est = (date: string, hhmm: string): Date => new Date(Date.parse(`${date}T${hhmm}:00Z`) + 5 * 3_600_000);
const row = (weekday: number, opensAt: string, closesAt: string, service: WeeklyHoursRow["service"] = "ALL"): WeeklyHoursRow =>
  ({ weekday, opensAt, closesAt, service });
const store = (weekly: WeeklyHoursRow[], overrides: HoursOverride[] = []): StoreSchedule => ({ timeZone: TZ, weekly, overrides });

// 2027-01-15 is a Friday; 2027-01-18 a Monday.
const FRI = "2027-01-15";
const SAT = "2027-01-16";
const MON = "2027-01-18";

describe("localParts", () => {
  it("converts an instant to store-local date, ISO weekday and minutes", () => {
    expect(localParts(est(SAT, "01:30"), TZ)).toEqual({ date: SAT, weekday: 6, minutes: 90 });
    expect(localParts(new Date("2027-01-18T04:59:00Z"), TZ)).toEqual({ date: "2027-01-17", weekday: 7, minutes: 1439 });
  });
});

describe("overnight windows", () => {
  const s = store([row(5, "18:00", "02:00")]);

  it("CAT-006: Fri 18:00–02:00 is open Sat 01:30", () => {
    expect(isOpenAt(s, est(SAT, "01:30"), "PICKUP")).toBe(true);
  });

  it("CAT-006: closes at 02:00 Sat and is closed before 18:00 Fri", () => {
    expect(isOpenAt(s, est(SAT, "02:00"), "PICKUP")).toBe(false);
    expect(isOpenAt(s, est(FRI, "17:59"), "PICKUP")).toBe(false);
    expect(closingTimeAfter(s, est(FRI, "23:00"), "PICKUP")).toEqual(est(SAT, "02:00"));
  });

  it("CAT-006: an override on Friday governs Friday's spill into Saturday", () => {
    const closed = store([row(5, "18:00", "02:00")], [{ date: FRI, closed: true, opensAt: null, closesAt: null }]);
    expect(isOpenAt(closed, est(SAT, "01:30"), "PICKUP")).toBe(false);
    const short = store([row(5, "18:00", "02:00")], [{ date: FRI, closed: false, opensAt: "18:00", closesAt: "01:00" }]);
    expect(isOpenAt(short, est(SAT, "00:30"), "PICKUP")).toBe(true);
    expect(isOpenAt(short, est(SAT, "01:30"), "PICKUP")).toBe(false);
  });

  it("an override on Saturday does not cut Friday's spill", () => {
    const s2 = store([row(5, "18:00", "02:00")], [{ date: SAT, closed: true, opensAt: null, closesAt: null }]);
    expect(isOpenAt(s2, est(SAT, "01:30"), "PICKUP")).toBe(true);
  });
});

describe("overrides", () => {
  it("EC-007: CAT-009: a closed override on 2026-12-25 closes the store all day", () => {
    const s = store([row(5, "11:00", "22:00")], [{ date: "2026-12-25", closed: true, opensAt: null, closesAt: null }]);
    expect(isOpenAt(s, est("2026-12-25", "12:00"), "DELIVERY")).toBe(false);
    expect(nextOpening(s, est("2026-12-25", "12:00"), "DELIVERY")).toEqual(est("2027-01-01", "11:00"));
  });

  it("special hours replace that date's weekly rows for every service", () => {
    const s = store([row(1, "11:00", "22:00", "PICKUP")], [{ date: MON, closed: false, opensAt: "15:00", closesAt: "18:00" }]);
    expect(isOpenAt(s, est(MON, "12:00"), "PICKUP")).toBe(false);
    expect(isOpenAt(s, est(MON, "16:00"), "PICKUP")).toBe(true);
    expect(isOpenAt(s, est(MON, "16:00"), "DELIVERY")).toBe(true);
  });

  it("an open override without hours is treated as closed", () => {
    const s = store([row(1, "11:00", "22:00")], [{ date: MON, closed: false, opensAt: null, closesAt: null }]);
    expect(isOpenAt(s, est(MON, "12:00"), "PICKUP")).toBe(false);
  });
});

describe("split and adjacent windows", () => {
  const split = store([row(1, "11:00", "14:00"), row(1, "17:00", "22:00")]);

  it("lunch + dinner rows: closed between, next opening is dinner", () => {
    expect(isOpenAt(split, est(MON, "12:00"), "PICKUP")).toBe(true);
    expect(isOpenAt(split, est(MON, "15:00"), "PICKUP")).toBe(false);
    expect(closingTimeAfter(split, est(MON, "12:00"), "PICKUP")).toEqual(est(MON, "14:00"));
    expect(nextOpening(split, est(MON, "15:00"), "PICKUP")).toEqual(est(MON, "17:00"));
  });

  it("adjacent windows close at the end of the last one", () => {
    const s = store([row(1, "11:00", "15:00"), row(1, "15:00", "22:00")]);
    expect(closingTimeAfter(s, est(MON, "12:00"), "PICKUP")).toEqual(est(MON, "22:00"));
  });

  it("nextOpening returns the instant itself when open; null with no hours", () => {
    expect(nextOpening(split, est(MON, "12:00"), "PICKUP")).toEqual(est(MON, "12:00"));
    expect(nextOpening(store([]), est(MON, "12:00"), "PICKUP")).toBeNull();
    expect(closingTimeAfter(split, est(MON, "15:00"), "PICKUP")).toBeNull();
  });

  it("00:00–00:00 every day is open around the clock (no closing within the horizon)", () => {
    const s = store([1, 2, 3, 4, 5, 6, 7].map((d) => row(d, "00:00", "00:00")));
    expect(isOpenAt(s, est(MON, "03:00"), "PICKUP")).toBe(true);
    expect(closingTimeAfter(s, est(MON, "03:00"), "PICKUP")).toBeNull();
  });

  it("rejects malformed times with INVALID_HOURS", () => {
    const bad = store([row(1, "9:00", "22:00")]);
    expect(() => isOpenAt(bad, est(MON, "12:00"), "PICKUP")).toThrow(DomainError);
    expect(() => isOpenAt(store([row(1, "11:00", "25:00")]), est(MON, "12:00"), "PICKUP")).toThrow(/HH:MM/);
  });
});

describe("service filter", () => {
  const s = store([row(1, "11:00", "21:00"), row(1, "21:00", "23:00", "PICKUP"), row(2, "11:00", "21:00", "DELIVERY")]);

  it("PICKUP rows apply to pickup only; ALL rows to both", () => {
    expect(isOpenAt(s, est(MON, "12:00"), "DELIVERY")).toBe(true);
    expect(isOpenAt(s, est(MON, "22:00"), "PICKUP")).toBe(true);
    expect(isOpenAt(s, est(MON, "22:00"), "DELIVERY")).toBe(false);
    expect(closingTimeAfter(s, est(MON, "20:00"), "PICKUP")).toEqual(est(MON, "23:00"));
    expect(closingTimeAfter(s, est(MON, "20:00"), "DELIVERY")).toEqual(est(MON, "21:00"));
  });

  it("DELIVERY rows do not open the store for pickup", () => {
    expect(isOpenAt(s, est("2027-01-19", "12:00"), "PICKUP")).toBe(false);
    expect(isOpenAt(s, est("2027-01-19", "12:00"), "DELIVERY")).toBe(true);
  });
});

describe("last-order cutoff", () => {
  const s = store([row(1, "11:00", "22:00")]);
  const cut = (hhmm: string, service: "PICKUP" | "DELIVERY", prepMinutes = 15, busyExtraMinutes = 0) =>
    asapCutoff({ schedule: s, instant: est(MON, hhmm), service, prepMinutes, busyExtraMinutes });

  it("CAT-008: close 22:00, prep 15, ASAP pickup at 21:45 → STORE_CLOSING_SOON", () => {
    expect(cut("21:45", "PICKUP")).toEqual({ ok: false, code: "STORE_CLOSING_SOON" });
  });

  it("CAT-008: pickup ready by closing − 5 min is allowed; busy minutes count", () => {
    expect(cut("21:40", "PICKUP")).toEqual({ ok: true });
    expect(cut("21:40", "PICKUP", 15, 1)).toEqual({ ok: false, code: "STORE_CLOSING_SOON" });
  });

  it("CAT-008: delivery only needs ready_at ≤ closing", () => {
    expect(cut("21:45", "DELIVERY")).toEqual({ ok: true });
    expect(cut("21:46", "DELIVERY")).toEqual({ ok: false, code: "STORE_CLOSING_SOON" });
  });

  it("closed store → STORE_CLOSED; bad durations throw", () => {
    expect(cut("22:30", "PICKUP")).toEqual({ ok: false, code: "STORE_CLOSED" });
    expect(() => cut("12:00", "PICKUP", -1)).toThrow(DomainError);
    expect(() => cut("12:00", "PICKUP", 15, 1.5)).toThrow(DomainError);
  });
});

describe("category service windows", () => {
  const breakfast = [{ days: [1, 2, 3, 4, 5], from: "07:00", to: "11:00" }];

  it("null means always served; [] means never", () => {
    expect(isWithinWindows(null, est(MON, "03:00"), TZ)).toBe(true);
    expect(isWithinWindows([], est(MON, "08:00"), TZ)).toBe(false);
  });

  it("weekday breakfast window in store time", () => {
    expect(isWithinWindows(breakfast, est(MON, "08:00"), TZ)).toBe(true);
    expect(isWithinWindows(breakfast, est(MON, "11:00"), TZ)).toBe(false);
    expect(isWithinWindows(breakfast, est(SAT, "08:00"), TZ)).toBe(false);
  });

  it("a window with to < from runs into the next day", () => {
    const late = [{ days: [5], from: "22:00", to: "02:00" }];
    expect(isWithinWindows(late, est(SAT, "01:00"), TZ)).toBe(true);
    expect(isWithinWindows(late, est("2027-01-17", "01:00"), TZ)).toBe(false);
  });
});

describe("end of service day (86 default, §4)", () => {
  it("CAT-004: 23:00 → next day 04:00; 02:00 → same day 04:00; 04:00 → next day", () => {
    expect(endOfServiceDay(est(MON, "23:00"), TZ)).toEqual(est("2027-01-19", "04:00"));
    expect(endOfServiceDay(est(MON, "02:00"), TZ)).toEqual(est(MON, "04:00"));
    expect(endOfServiceDay(est(MON, "04:00"), TZ)).toEqual(est("2027-01-19", "04:00"));
  });

  it("CAT-004: across spring forward the boundary is 04:00 EDT", () => {
    expect(endOfServiceDay(new Date("2027-03-14T04:00:00Z"), TZ)).toEqual(new Date("2027-03-14T08:00:00Z"));
  });
});
