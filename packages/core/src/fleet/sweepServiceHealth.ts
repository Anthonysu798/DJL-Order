// Worker: forgets samples older than a day (09 §11a). The page shows an hour; a day is kept so the morning can look back
// at the night. Counted on the database's clock, which stamped the rows (0069).
import type { Pool } from "pg";

export const KEEP_SAMPLES_HOURS = 24;

/** Returns how many samples were deleted. Needs the worker's login (app_system): nobody else may delete here. */
export async function sweepServiceHealth(deps: { readonly pool: Pick<Pool, "query"> }): Promise<number> {
  const gone = await deps.pool.query("DELETE FROM service_health WHERE sampled_at < clock_timestamp() - make_interval(hours => $1)", [KEEP_SAMPLES_HOURS]);
  return gone.rowCount ?? 0;
}
