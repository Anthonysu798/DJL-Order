import { describe, expect, it } from "vitest";
import { formatKm } from "./distance.ts";
import { formatTime, hasPassed, minutesLeft } from "./time.ts";

describe("time", () => {
  const now = Date.parse("2026-12-21T17:00:00Z");
  it("rounds minutes left up and stops at zero", () => {
    expect(minutesLeft("2026-12-21T17:14:01Z", now)).toBe(15);
    expect(minutesLeft("2026-12-21T16:59:00Z", now)).toBe(0);
    expect(minutesLeft("garbage", now)).toBe(0);
  });
  it("treats invalid or past instants as passed", () => {
    expect(hasPassed("2026-12-21T17:00:00Z", now)).toBe(true);
    expect(hasPassed("2026-12-21T17:00:01Z", now)).toBe(false);
    expect(hasPassed("garbage", now)).toBe(true);
  });
  it("formats clock time in the given zone", () => {
    expect(formatTime("2026-12-21T17:20:00Z", "en-CA", "America/Toronto")).toMatch(/12:20/);
  });
});

describe("formatKm", () => {
  it("shows one decimal under 10 km, in the locale", () => {
    expect(formatKm(1.24, "en-CA")).toBe("1.2");
    expect(formatKm(1.24, "fr-CA")).toBe("1,2");
    expect(formatKm(12, "en-CA")).toBe("12");
  });
});
