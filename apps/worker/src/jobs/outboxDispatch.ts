// Job: deliver queued external effects after commit (specs/00 §5 step 6). Handlers are registered per topic as the
// adapters land (payment.* in M3, pos.* and notify.* in M5, delivery.* in M6); unknown topics go DEAD, not in a loop.
import { dispatchOnce, type OutboxHandlers } from "@maple/core";
import type { Job } from "../schedule.ts";
import type { JobDeps } from "./deps.ts";

export function outboxDispatchJob(deps: JobDeps, handlers: OutboxHandlers): Job {
  return {
    name: "outbox.dispatch",
    everyMs: 1_000,
    run: async () => {
      const report = await dispatchOnce({ pool: deps.pool, handlers, now: deps.clock.now(), clock: () => deps.clock.now(), logger: deps.logger });
      if (report.claimed + report.expiredLeases > 0) deps.logger.info("outbox.batch", { ...report });
    },
  };
}
