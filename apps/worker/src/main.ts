// Process entry: pnpm --filter @maple/app-worker dev
import { createContainer } from "./container.ts";
import { startHealthServer, STUCK_AFTER_MS } from "./health.ts";
import { createScheduler } from "./schedule.ts";

const { config, jobs, logger, close } = createContainer(process.env);
const scheduler = createScheduler(jobs, logger);
scheduler.start();
if (config.health) startHealthServer({ ...config.health, version: config.version, stuck: () => scheduler.stuck(STUCK_AFTER_MS) });
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => void scheduler.stop().then(close).then(() => process.exit(0)));
}
