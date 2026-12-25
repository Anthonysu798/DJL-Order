import { afterEach, describe, expect, it, vi } from "vitest";
import { createHealthReporter, SAMPLE_EVERY_MS, type HealthReporter } from "./healthReporter.ts";
import type { ProcessMeter } from "./processMeter.ts";

const figures = {
  cpu: { process_pct: 12.5, load_1m: 1.25, cores: 4 },
  memory: { rss_bytes: 200_000_000, heap_used_bytes: 50_000_000, heap_limit_bytes: 400_000_000, machine_total_bytes: 8_000_000_000, machine_free_bytes: 3_000_000_000 },
  event_loop: { p50_ms: 20, p99_ms: 31.5 },
};
const meter = (read: ProcessMeter["read"] = () => figures): ProcessMeter => ({ read, stop: () => undefined });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let r: HealthReporter | null = null;
afterEach(() => { r?.stop(); r = null; vi.useRealTimers(); });

function sink() {
  const writes: unknown[][] = [];
  let down = false;
  return { writes, fail: (on: boolean) => { down = on; }, pool: { query: async (_text: string, values: unknown[]) => { if (down) throw new Error("connection refused"); writes.push(values); } } };
}

describe("health reporter (09 §11a)", () => {
  it("writes what the process measured and what it answered since the last sample, and nothing about a caller", async () => {
    const s = sink();
    let at = Date.UTC(2026, 11, 24, 12, 0, 0);
    r = createHealthReporter({ pool: s.pool, service: "api", version: "abc1234", meter: meter(), disk: async () => ({ total_bytes: 1_000, free_bytes: 400 }), now: () => at });
    r.record(false, 12);
    r.record(true, 40);
    r.record(false, 1_500); // a second is slow
    at += 61_400;
    expect(await r.sample()).toBe(true);
    expect(s.writes).toEqual([[r.instanceId, "api", "abc1234", new Date(Date.UTC(2026, 11, 24, 12, 0, 0)), 61, 12.5, 1.25, 4, 200_000_000, 50_000_000, 400_000_000, 8_000_000_000, 3_000_000_000, 31.5, 1_000, 400, 3, 1, 1]]);
    expect(r.instanceId).toMatch(UUID);
    at += 30_000;
    r.record(false, 5);
    await r.sample();
    expect(s.writes[1]?.slice(4, 5)).toEqual([30]); // only the time since the last sample
    expect(s.writes[1]?.slice(-3)).toEqual([1, 0, 0]); // and only what was answered in it
  });

  it("a sample under way when the process closes writes nothing and reports nothing", async () => {
    const s = sink();
    const failures: unknown[] = [];
    let answer: (d: null) => void = () => undefined;
    r = createHealthReporter({ pool: s.pool, service: "api", version: "abc1234", meter: meter(), disk: () => new Promise((done) => { answer = done; }), onFailure: (e) => failures.push(e) });
    const under = r.sample();
    r.stop();
    s.fail(true); // the pool is closed
    answer(null);
    expect(await under).toBe(false);
    expect([s.writes, failures]).toEqual([[], []]);
  });

  it("every start gets its own id", () => {
    const s = sink();
    const other = createHealthReporter({ pool: s.pool, service: "worker", version: "abc1234", meter: meter() });
    r = createHealthReporter({ pool: s.pool, service: "worker", version: "abc1234", meter: meter() });
    expect(other.instanceId).not.toBe(r.instanceId);
    other.stop();
  });

  it("a write that fails is reported once, never throws, and is reported again only after one went through", async () => {
    const s = sink();
    const failures: unknown[] = [];
    r = createHealthReporter({ pool: s.pool, service: "mcp", version: "abc1234", meter: meter(), disk: async () => null, onFailure: (e) => { failures.push(e); throw new Error("the log is down too"); } });
    s.fail(true);
    expect(await r.sample()).toBe(false);
    expect(await r.sample()).toBe(false);
    expect(failures).toHaveLength(1);
    s.fail(false);
    expect(await r.sample()).toBe(true);
    s.fail(true);
    expect(await r.sample()).toBe(false);
    expect(failures).toHaveLength(2);
  });

  it("a meter that throws or hands over rubbish does not reach the service or the table", async () => {
    const s = sink();
    r = createHealthReporter({ pool: s.pool, service: "api", version: "abc1234", disk: async () => null,
      meter: meter(() => ({ ...figures, cpu: { process_pct: Number.NaN, load_1m: Number.POSITIVE_INFINITY, cores: 0 }, event_loop: { p50_ms: 0, p99_ms: -4 } })) });
    expect(await r.sample()).toBe(true);
    expect(s.writes[0]?.slice(5, 8)).toEqual([0, 0, 1]);
    expect(s.writes[0]?.slice(13, 16)).toEqual([0, null, null]);
    r.stop();
    r = createHealthReporter({ pool: s.pool, service: "api", version: "abc1234", meter: meter(() => { throw new Error("no figures"); }) });
    expect(await r.sample()).toBe(false);
  });

  it("writes nothing until it is started, then soon and once every interval, and stops when told", async () => {
    vi.useFakeTimers();
    const s = sink();
    r = createHealthReporter({ pool: s.pool, service: "worker", version: "abc1234", meter: meter(), disk: async () => null });
    await vi.advanceTimersByTimeAsync(2 * SAMPLE_EVERY_MS);
    expect(s.writes).toHaveLength(0); // a one-off script that only builds the container
    r.start();
    r.start();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(s.writes).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2 * SAMPLE_EVERY_MS);
    expect(s.writes).toHaveLength(3);
    r.stop();
    await vi.advanceTimersByTimeAsync(3 * SAMPLE_EVERY_MS);
    expect(s.writes).toHaveLength(3);
  });
});
