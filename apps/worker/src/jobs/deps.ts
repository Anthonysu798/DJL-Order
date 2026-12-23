// What every job receives from the composition root.
import type { Logger } from "@maple/observability";
import type { Pool } from "pg";

export interface JobDeps {
  readonly pool: Pool;
  readonly logger: Logger;
  readonly clock: { now(): Date };
}
