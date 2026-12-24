// Money, time and list formatting: per-locale output, never throws on bad input.
import { describe, expect, it } from "vitest";
import { formatCents, formatClock, formatDay, formatElapsed, formatList, formatScheduled } from "./index.ts";

const at = "2026-12-26T23:30:00Z";

describe("formatting", () => {
  it("formats integer cents as CAD per locale and refuses fractions", () => {
    expect(formatCents(5723, "en-CA")).toBe("$57.23");
    expect(formatCents(5723, "zh-Hans")).toBe("$57.23");
    expect(formatCents(5723, "zh-Hant")).toBe("$57.23");
    expect(formatCents(5723, "fr-CA").replace(/\s/g, " ")).toBe("57,23 $");
    expect(formatCents(-850, "en-CA", { signed: true })).toBe("-$8.50");
    expect(() => formatCents(57.5, "en-CA")).toThrow(/integer cents/);
  });

  it("formats times in the store zone and survives bad dates and zones", () => {
    expect(formatClock(at, "en-CA", "America/Toronto")).toMatch(/6:30\sp\.m\./);
    expect(formatClock(at, "en-CA", "America/Regina")).toMatch(/5:30\sp\.m\./);
    expect(formatClock("not a date", "en-CA", "America/Toronto")).toBe("—");
    expect(formatDay("2035-12-31T12:00:00Z", "en-CA", "UTC", true)).toBe("Dec 31, 2035");
    expect(formatDay("2035-12-31T12:00:00Z", "zh-Hans", "UTC", true)).toBe("2035年12月31日");
    expect(formatDay(new Date(Number.NaN), "fr-CA", "America/Toronto")).toBe("—");
    expect(formatClock(at, "en-CA", "Mars/Olympus_Mons")).toBe(formatClock(at, "en-CA", "America/Toronto"));
    expect(formatScheduled(at, "en-CA", "America/Toronto")).toMatch(/EST/);
    expect(formatClock(at, "zh-Hant", "America/Toronto")).toMatch(/6:30/);
  });

  it("elapsed timers and lists", () => {
    expect(formatElapsed(102_000)).toBe("1:42");
    expect(formatElapsed(3_723_000)).toBe("1:02:03");
    expect(formatElapsed(Number.NaN)).toBe("0:00");
    expect(formatElapsed(-5000)).toBe("0:00");
    expect(formatList(["Regular ice", "Medium", "", "70%"], "en-CA")).toBe("Regular ice, Medium, 70%");
    expect(formatList(["少冰", "中杯"], "zh-Hant")).toBe("少冰、中杯");
    expect(formatList([], "fr-CA")).toBe("");
  });
});
