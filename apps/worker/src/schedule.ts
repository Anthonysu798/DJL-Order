// The worker's job table and run loop. Each job runs on its own interval; a run never overlaps itself, a failing
// job is logged and retried on its next tick, and stop() waits for in-flight runs to finish.
import type { Logger } from "@maple/observability";

export interface Job {
  readonly name: string;
  readonly everyMs: number;
  readonly run: () => Promise<void>;
}

export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface Scheduler {
  start(): void;
  stop(): Promise<void>;
}

export function createScheduler(jobs: readonly Job[], logger: Logger, timers: Timers = globalThis as unknown as Timers): Scheduler {
  let stopped = true;
  const handles = new Map<string, unknown>();
  const running = new Set<Promise<void>>();

  const tick = (job: Job): void => {
    if (stopped) return;
    const p = job.run()
      .catch((error: unknown) => logger.error("job.failed", { job: job.name, err: error }))
      .finally(() => {
        running.delete(p);
        if (!stopped) handles.set(job.name, timers.setTimeout(() => tick(job), job.everyMs));
      });
    running.add(p);
  };

  return {
    start() {
      if (!stopped) return;
      stopped = false;
      for (const job of jobs) handles.set(job.name, timers.setTimeout(() => tick(job), 0));
      logger.info("scheduler.started", { jobs: jobs.map((j) => j.name) });
    },
    async stop() {
      stopped = true;
      for (const h of handles.values()) timers.clearTimeout(h);
      handles.clear();
      await Promise.allSettled([...running]);
      logger.info("scheduler.stopped");
    },
  };
}
