// Process entry: pnpm --filter @maple/app-worker dev
import { createContainer } from "./container.ts";
import { createScheduler } from "./schedule.ts";

const { jobs, logger, close } = createContainer(process.env);
const scheduler = createScheduler(jobs, logger);
scheduler.start();
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => void scheduler.stop().then(close).then(() => process.exit(0)));
}
