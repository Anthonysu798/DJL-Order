import { describe, expect, it } from "vitest";
import { secondsLeft, waitSeconds } from "./useCountdown.ts";

describe("the wait before another try", () => {
  it("is whole seconds, rounded up, at most an hour", () => {
    expect(waitSeconds(42)).toBe(42);
    expect(waitSeconds(0.2)).toBe(1);
    expect(waitSeconds(86_400)).toBe(3600);
  });
  it("is no wait at all when the caller knows none", () => {
    for (const none of [undefined, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) expect(waitSeconds(none)).toBe(0);
  });
  it("counts from the clock, so a tab that slept catches up", () => {
    expect(secondsLeft(60_000, 0)).toBe(60);
    expect(secondsLeft(60_000, 59_001)).toBe(1);
    expect(secondsLeft(60_000, 60_000)).toBe(0);
    expect(secondsLeft(60_000, 500_000)).toBe(0);
  });
});
