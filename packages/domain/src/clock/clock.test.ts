import { describe, expect, it } from "vitest";
import { fixedClock, MINUTE_MS } from "./clock.ts";

describe("fixedClock", () => {
  it("returns the same instant until advanced, and copies are independent", () => {
    const clock = fixedClock("2026-12-21T18:00:00Z");
    const a = clock.now();
    a.setFullYear(1999);
    expect(clock.now().toISOString()).toBe("2026-12-21T18:00:00.000Z");
    clock.advance(3 * MINUTE_MS);
    expect(clock.now().toISOString()).toBe("2026-12-21T18:03:00.000Z");
    clock.set("2026-12-21T13:00:00-05:00");
    expect(clock.now().toISOString()).toBe("2026-12-21T18:00:00.000Z");
  });

  it("refuses times without a zone or that do not parse", () => {
    expect(() => fixedClock("2026-12-21T18:00:00")).toThrow(/zone/);
    expect(() => fixedClock("not-a-dateZ")).toThrow(/invalid/);
  });
});
