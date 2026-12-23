import { describe, expect, it } from "vitest";
import { systemClock } from "./systemClock.ts";

describe("systemClock", () => {
  it("returns a fresh Date each call (callers may mutate theirs)", () => {
    const a = systemClock.now();
    a.setFullYear(1999);
    expect(systemClock.now().getFullYear()).toBeGreaterThan(2025);
  });
});
