// One-shot invariant check (`pnpm test:invariants`, specs/12 §4): run after e2e/chaos suites against their database.
// Exit code 1 when any invariant fails; the violations are logged by id (no PII).
import { createContainer } from "./container.ts";

const { checkInvariantsOnce, close } = createContainer(process.env);
const failed = await checkInvariantsOnce();
await close();
process.stdout.write(failed === 0 ? "Invariants OK\n" : `${failed} invariant(s) violated — see the error log\n`);
process.exit(failed === 0 ? 0 : 1);
