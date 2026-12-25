// Measures this API process for the console's system page (09 §11a): requests per minute for the last hour, and the
// process figures of core's meter (processor time, memory, how late the event loop runs). Kept in memory: a restart
// starts from zero, and every instance has its own numbers. Nothing about a caller is kept: a count, a status class and
// a duration. What every instance writes to the database for the list of instances is core's healthReporter.
import type { SystemHealth, TrafficMinute } from "@maple/contracts";
import { createProcessMeter, type ProcessMeter } from "@maple/core";

const MINUTE = 60_000;
const KEEP_MINUTES = 60;
const SLOW_MS = 1_000;

export type ProcessHealth = Pick<SystemHealth, "cpu" | "memory" | "event_loop" | "traffic"> & { readonly started_at: string; readonly uptime_s: number; readonly runtime: string };

export interface SystemSampler {
  /** This instance's id in the list of instances; absent when the process writes no samples. */
  readonly instanceId?: string;
  /** One answered request. */
  record(status: number, ms: number): void;
  snapshot(): ProcessHealth;
  stop(): void;
}

interface Bucket { requests: number; errors: number; slow: number }

export function createSystemSampler(now: () => number = Date.now, meter: ProcessMeter = createProcessMeter()): SystemSampler {
  const started = now();
  const minutes = new Map<number, Bucket>();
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
      return { started_at: new Date(started).toISOString(), uptime_s: Math.max(0, Math.floor((at - started) / 1000)), runtime: `node ${process.versions.node}`, ...meter.read(), traffic };
    },
    stop() { meter.stop(); },
  };
}
