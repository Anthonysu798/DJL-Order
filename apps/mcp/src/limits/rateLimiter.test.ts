import { describe, expect, it } from "vitest";
import { ipSubject, MAX_KEYS, RateLimiter } from "./rateLimiter.ts";

describe("RateLimiter (06 §10)", () => {
  it("allows max hits per window, then reports seconds until reset", () => {
    let now = 0;
    const rl = new RateLimiter(() => now);
    const limit = { name: "t", max: 2, windowMs: 10_000 };
    expect(rl.hit(limit, "a")).toBeNull();
    expect(rl.hit(limit, "a")).toBeNull();
    expect(rl.hit(limit, "a")).toBe(10);
    expect(rl.hit(limit, "b")).toBeNull();
    now = 9_500;
    expect(rl.hit(limit, "a")).toBe(1);
    now = 10_000;
    expect(rl.hit(limit, "a")).toBeNull();
  });

  it("hashes IPs so limiter keys hold no address", () => {
    expect(ipSubject("203.0.113.9")).not.toContain("203");
    expect(ipSubject("203.0.113.9")).toBe(ipSubject("203.0.113.9"));
  });

  it("review M2: a flood of new keys evicts the oldest, never resets a live caller's window", () => {
    const now = 0;
    const rl = new RateLimiter(() => now);
    const tight = { name: "co", max: 1, windowMs: 600_000 };
    for (let i = 0; i < MAX_KEYS - 1; i++) rl.hit({ name: "flood", max: 1, windowMs: 600_000 }, `junk-${i}`);
    expect(rl.hit(tight, "victim-cart")).toBeNull(); // newest key
    for (let i = 0; i < 1_000; i++) rl.hit({ name: "flood", max: 1, windowMs: 600_000 }, `more-${i}`);
    expect(rl.hit(tight, "victim-cart")).not.toBeNull(); // still limited after the sweep
  });
});
