// Measures this API process for the console's system page (09 §11a): requests per minute for the last hour, processor
// time, memory, and how late the event loop runs. Kept in memory: a restart starts from zero, and every instance has
// its own numbers. Nothing about a caller is kept: a count, a status class and a duration.
import { monitorEventLoopDelay } from "node:perf_hooks";
import os from "node:os";
import v8 from "node:v8";
import type { SystemHealth, TrafficMinute } from "@maple/contracts";

const MINUTE = 60_000;
const KEEP_MINUTES = 60;
const SLOW_MS = 1_000;
const CPU_EVERY_MS = 5_000;

export type ProcessHealth = Pick<SystemHealth, "cpu" | "memory" | "event_loop" | "traffic"> & { readonly started_at: string; readonly uptime_s: number; readonly runtime: string };

export interface SystemSampler {
  /** One answered request. */
  record(status: number, ms: number): void;
  snapshot(): ProcessHealth;
  stop(): void;
}

interface Bucket { requests: number; errors: number; slow: number }

export function createSystemSampler(now: () => number = Date.now): SystemSampler {
  const started = now();
  const minutes = new Map<number, Bucket>();
  const delay = monitorEventLoopDelay({ resolution: 20 });
  delay.enable();
  let cpuAt = process.hrtime.bigint();
  let cpuUsed = process.cpuUsage();
  let cpuPct = 0;
  const tick = setInterval(() => {
    const at = process.hrtime.bigint();
    const used = process.cpuUsage(cpuUsed);
    const elapsedMicros = Number(at - cpuAt) / 1_000;
    cpuPct = elapsedMicros > 0 ? ((used.user + used.system) / elapsedMicros) * 100 : 0;
    cpuAt = at;
    cpuUsed = process.cpuUsage();
  }, CPU_EVERY_MS);
  tick.unref();
  // The delay figures cover the last minute or so, not the whole life of the process.
  const fresh = setInterval(() => delay.reset(), MINUTE);
  fresh.unref();

  const trim = (current: number) => { for (const k of minutes.keys()) if (k <= current - KEEP_MINUTES) minutes.delete(k); };
  return {
    record(status, ms) {
      const minute = Math.floor(now() / MINUTE);
      let b = minutes.get(minute);
      if (!b) { b = { requests: 0, errors: 0, slow: 0 }; minutes.set(minute, b); trim(minute); }
      b.requests += 1;
      if (status >= 500) b.errors += 1;
      if (ms >= SLOW_MS) b.slow += 1;
    },
    snapshot() {
      const at = now();
      trim(Math.floor(at / MINUTE));
      const traffic: TrafficMinute[] = [...minutes.entries()].sort((a, b) => a[0] - b[0]).map(([minute, b]) => ({ at: new Date(minute * MINUTE).toISOString(), ...b }));
      const mem = process.memoryUsage();
      const nanos = (v: number) => (Number.isFinite(v) ? Math.round(v / 10_000) / 100 : 0);
      return {
        started_at: new Date(started).toISOString(), uptime_s: Math.max(0, Math.floor((at - started) / 1000)), runtime: `node ${process.versions.node}`,
        cpu: { process_pct: Math.round(cpuPct * 10) / 10, load_1m: Math.round((os.loadavg()[0] ?? 0) * 100) / 100, cores: os.availableParallelism() },
        memory: { rss_bytes: mem.rss, heap_used_bytes: mem.heapUsed, heap_limit_bytes: v8.getHeapStatistics().heap_size_limit, machine_total_bytes: os.totalmem(), machine_free_bytes: os.freemem() },
        event_loop: { p50_ms: nanos(delay.percentile(50)), p99_ms: nanos(delay.percentile(99)) },
        traffic,
      };
    },
    stop() { clearInterval(tick); clearInterval(fresh); delay.disable(); },
  };
}
