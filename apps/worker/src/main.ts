// Process entry: pnpm --filter @maple/app-worker dev
import { createContainer } from "./container.ts";
import { startHealthServer, STUCK_AFTER_MS } from "./health.ts";
import { createScheduler } from "./schedule.ts";

const { config, jobs, fleet, logger, ready, close } = createContainer(process.env);
const scheduler = createScheduler(jobs, logger);
/** Jobs start once the login is known to be the right kind. While it isn't, nothing runs and the health answer stays "not started". */
async function startWhenSafe(): Promise<void> {
  if (await ready()) {
    scheduler.start();
    fleet.start(); // 09 §11a: one sample a minute for the console's list of running processes
    return;
  }
  setTimeout(() => void startWhenSafe(), 10_000);
}
void startWhenSafe();
if (config.health) startHealthServer({ ...config.health, version: config.version, stuck: () => scheduler.stuck(STUCK_AFTER_MS) });
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => void scheduler.stop().then(close).then(() => process.exit(0)));
}
