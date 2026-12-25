// Writes one sample of this process to service_health about once a minute (09 §11a, 0069), so the console can list every
// running instance and not only the one that answers. Off the request path: a timer, one small INSERT, nothing awaited
// by a request or a job. A write that fails is reported once and the process carries on; the sample is lost, so the
// history shows a gap for that minute. The database's clock stamps each row, never this process's.
import { randomUUID } from "node:crypto";
import type { FleetService } from "@maple/contracts";
import { createProcessMeter, readDisk, type DiskFigures, type ProcessMeter } from "./processMeter.ts";

export const SAMPLE_EVERY_MS = 60_000;
/** The first sample comes early, so a process that has just started is on the list within seconds. */
const FIRST_AFTER_MS = 6_000;
const SLOW_MS = 1_000;
const MAX_COUNT = 2_000_000_000;

/** Where a sample goes: a pg Pool in the running services. */
export interface SampleSink { query(text: string, values: unknown[]): Promise<unknown> }

export interface HealthReporterOptions {
  /** Any login that may add a row: the api's and mcp's own pool (app_rw) or the worker's (app_system). */
  readonly pool: SampleSink;
  readonly service: FleetService;
  /** The commit this process runs. */
  readonly version: string;
  /** Called when writing starts to fail, and not again until a write has gone through. */
  readonly onFailure?: (error: unknown) => void;
  readonly everyMs?: number;
  /** Tests bring their own. */
  readonly meter?: ProcessMeter;
  readonly disk?: () => Promise<DiskFigures | null>;
  readonly now?: () => number;
}

export interface HealthReporter {
  /** Random at every start. */
  readonly instanceId: string;
  /** One answered request (api, mcp) or one finished job run (worker). */
  record(failed: boolean, ms: number): void;
  /** Begins the timer: a first sample within seconds, then one every interval. A second call does nothing. */
  start(): void;
  /** Writes one sample now. True when it was stored; never throws. */
  sample(): Promise<boolean>;
  stop(): void;
}

const INSERT = `INSERT INTO service_health (instance_id, service, version, started_at, interval_s, cpu_pct, load_1m, cores, rss_bytes, heap_used_bytes,
    heap_limit_bytes, machine_total_bytes, machine_free_bytes, loop_p99_ms, disk_total_bytes, disk_free_bytes, requests, errors, slow)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`;

/** A figure the table accepts: a number from nothing up to `max`, whatever the platform handed us. */
const within = (value: number, max: number): number => (Number.isFinite(value) ? Math.min(Math.max(value, 0), max) : 0);
const whole = (value: number): number => Math.round(within(value, Number.MAX_SAFE_INTEGER));

/** Measures from now on, and writes nothing until `start()`: a one-off script that builds a container stays off the list. */
export function createHealthReporter(o: HealthReporterOptions): HealthReporter {
  const now = o.now ?? Date.now;
  const everyMs = o.everyMs ?? SAMPLE_EVERY_MS;
  const meter = o.meter ?? createProcessMeter();
  const disk = o.disk ?? readDisk;
  const instanceId = randomUUID();
  const startedAt = now();
  let since = startedAt;
  let counts = { requests: 0, errors: 0, slow: 0 };
  let failing = false;
  let started = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function sample(): Promise<boolean> {
    const at = now();
    const taken = counts;
    const intervalS = Math.min(3_600, Math.max(1, Math.round((at - since) / 1_000)));
    counts = { requests: 0, errors: 0, slow: 0 };
    since = at;
    try {
      const f = meter.read();
      const d = await disk();
      if (stopped) return false; // the process is closing: its pool may be gone
      await o.pool.query(INSERT, [
        instanceId, o.service, o.version, new Date(startedAt), intervalS, within(f.cpu.process_pct, 102_400), within(f.cpu.load_1m, 100_000), Math.max(1, whole(f.cpu.cores)),
        whole(f.memory.rss_bytes), whole(f.memory.heap_used_bytes), whole(f.memory.heap_limit_bytes), whole(f.memory.machine_total_bytes), whole(f.memory.machine_free_bytes),
        within(f.event_loop.p99_ms, 3_600_000), d ? whole(d.total_bytes) : null, d ? whole(d.free_bytes) : null, taken.requests, taken.errors, taken.slow,
      ]);
      failing = false;
      return true;
    } catch (error) {
      if (!failing && !stopped) {
        failing = true;
        try { o.onFailure?.(error); } catch { /* telling about it must not hurt the process either */ }
      }
      return false;
    }
  }

  const plan = (ms: number): void => {
    timer = setTimeout(() => void sample().finally(() => { if (!stopped) plan(everyMs); }), ms);
    timer.unref(); // never keeps a process alive that wants to exit
  };

  return {
    instanceId,
    start() {
      if (started || stopped) return;
      started = true;
      plan(Math.min(everyMs, FIRST_AFTER_MS));
    },
    record(failed, ms) {
      if (counts.requests >= MAX_COUNT) return;
      counts.requests += 1;
      if (failed) counts.errors += 1;
      if (ms >= SLOW_MS) counts.slow += 1;
    },
    sample,
    stop() {
      stopped = true;
      clearTimeout(timer);
      if (!o.meter) meter.stop();
    },
  };
}
