// Worker: forgets Idempotency-Keys whose time ran out (01 §3, 10 §8). Such a key is already free to be taken again, so
// deleting it changes no answer; keeping it would keep the stored answer for ever. A day of slack covers a clock that is
// a little off, and one run deletes a bounded number of rows, so the first run on an old table does not hold it up.
import type { Pool } from "pg";

const BATCH = 5_000;
const SLACK_MS = 86_400_000;

/** Returns how many keys were deleted. Needs the worker's login (app_system): the others see only their own keys. */
export async function sweepIdempotencyKeys(deps: { readonly pool: Pick<Pool, "query">; readonly clock: { now(): Date } }): Promise<number> {
  const gone = await deps.pool.query(
    `DELETE FROM idempotency_keys WHERE ctid = ANY (ARRAY(SELECT ctid FROM idempotency_keys WHERE expires_at < $1 LIMIT $2 FOR UPDATE SKIP LOCKED))`,
    [new Date(deps.clock.now().getTime() - SLACK_MS), BATCH]);
  return gone.rowCount ?? 0;
}
