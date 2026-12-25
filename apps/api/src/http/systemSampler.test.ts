import { afterEach, describe, expect, it } from "vitest";
import { createSystemSampler, type SystemSampler } from "./systemSampler.ts";

let s: SystemSampler | null = null;
afterEach(() => { s?.stop(); s = null; });

describe("system sampler (09 §11a)", () => {
  it("counts requests, server errors and slow answers by the minute, oldest first", () => {
    let at = Date.UTC(2026, 11, 24, 12, 0, 30);
    s = createSystemSampler(() => at);
    s.record(200, 12);
    s.record(503, 40);
    s.record(404, 1_500); // a refusal is not a server error; a second is slow
    at += 60_000;
    s.record(200, 5);
    expect(s.snapshot().traffic).toEqual([
      { at: "2026-12-24T12:00:00.000Z", requests: 3, errors: 1, slow: 1 },
      { at: "2026-12-24T12:01:00.000Z", requests: 1, errors: 0, slow: 0 },
    ]);
  });

  it("forgets minutes older than an hour", () => {
    let at = Date.UTC(2026, 11, 24, 12, 0, 0);
    s = createSystemSampler(() => at);
    s.record(200, 1);
    at += 61 * 60_000;
    s.record(200, 1);
    const { traffic, uptime_s } = s.snapshot();
    expect(traffic).toHaveLength(1);
    expect(traffic[0]?.at).toBe("2026-12-24T13:01:00.000Z");
    expect(uptime_s).toBe(61 * 60);
  });

  it("reports memory and processor figures as plain numbers, with nothing about a caller", () => {
    s = createSystemSampler();
    const snap = s.snapshot();
    expect(snap.memory.rss_bytes).toBeGreaterThan(0);
    expect(snap.memory.heap_limit_bytes).toBeGreaterThanOrEqual(snap.memory.heap_used_bytes);
    expect(snap.cpu.cores).toBeGreaterThan(0);
    expect(Object.keys(snap).sort()).toEqual(["cpu", "event_loop", "memory", "runtime", "started_at", "traffic", "uptime_s"]);
  });
});
