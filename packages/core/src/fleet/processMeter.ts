// Measures the process it runs in (09 §11a): processor time, memory, how late the event loop runs, and the disk of the
// volume it runs from. Shared by the api, the mcp server and the worker, so all three report the same figures the same
// way. It knows nothing about a caller.
import { statfs } from "node:fs/promises";
import os from "node:os";
import { monitorEventLoopDelay } from "node:perf_hooks";
import v8 from "node:v8";

const CPU_EVERY_MS = 5_000;
const LOOP_WINDOW_MS = 60_000;

export interface ProcessFigures {
  /** `process_pct` is this process over the last few seconds: 100 is one whole core. */
  readonly cpu: { readonly process_pct: number; readonly load_1m: number; readonly cores: number };
  readonly memory: { readonly rss_bytes: number; readonly heap_used_bytes: number; readonly heap_limit_bytes: number; readonly machine_total_bytes: number; readonly machine_free_bytes: number };
  /** How late timers fire: a busy process answers late. */
  readonly event_loop: { readonly p50_ms: number; readonly p99_ms: number };
}

export interface DiskFigures { readonly total_bytes: number; readonly free_bytes: number }

export interface ProcessMeter {
  read(): ProcessFigures;
  stop(): void;
}

export function createProcessMeter(): ProcessMeter {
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
  const fresh = setInterval(() => delay.reset(), LOOP_WINDOW_MS);
  fresh.unref();
  const nanos = (v: number) => (Number.isFinite(v) ? Math.round(v / 10_000) / 100 : 0);
  return {
    read() {
      const mem = process.memoryUsage();
      return {
        cpu: { process_pct: Math.round(cpuPct * 10) / 10, load_1m: Math.round((os.loadavg()[0] ?? 0) * 100) / 100, cores: os.availableParallelism() },
        memory: { rss_bytes: mem.rss, heap_used_bytes: mem.heapUsed, heap_limit_bytes: v8.getHeapStatistics().heap_size_limit, machine_total_bytes: os.totalmem(), machine_free_bytes: os.freemem() },
        event_loop: { p50_ms: nanos(delay.percentile(50)), p99_ms: nanos(delay.percentile(99)) },
      };
    },
    stop() { clearInterval(tick); clearInterval(fresh); delay.disable(); },
  };
}

/** The volume this process runs from; null where the platform does not say. */
export async function readDisk(): Promise<DiskFigures | null> {
  try {
    const s = await statfs(process.cwd());
    return { total_bytes: s.blocks * s.bsize, free_bytes: s.bavail * s.bsize };
  } catch { return null; }
}
