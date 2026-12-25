// The list of running processes on the console's System page (09 §11a). Every hour: samples older than a day go.
import { KEEP_SAMPLES_HOURS, sweepServiceHealth, type HealthReporter } from "@maple/core";
import type { Job } from "../schedule.ts";
import type { JobDeps } from "./deps.ts";

export function fleetJobs(deps: JobDeps): Job[] {
  return [{
    name: "fleet.sweep", everyMs: 3_600_000,
    run: async () => {
      const changed = await sweepServiceHealth(deps);
      if (changed > 0) deps.logger.info("sweep.done", { job: "fleet.sweep", checked: 0, changed, failed: 0, keep_hours: KEEP_SAMPLES_HOURS });
    },
  }];
}

/** The worker answers no requests: what it reports as traffic is its job runs, and the ones that threw as errors. */
export function countedJobs(jobs: readonly Job[], fleet: Pick<HealthReporter, "record">): Job[] {
  return jobs.map((job) => ({
    ...job,
    run: async () => {
      const from = performance.now();
      try {
        await job.run();
        fleet.record(false, performance.now() - from);
      } catch (error) {
        fleet.record(true, performance.now() - from);
        throw error; // the scheduler logs it and tries again at the next tick, as before
      }
    },
  }));
}
