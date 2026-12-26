// Retention (09 §17): a notice is kept 30 days, read or not. What it pointed to (the exception, the case, the audit
// line) stays where it is; only the bell forgets. Read marks go with their notice.
import type { NoticeDeps } from "./staffReader.ts";

export const STAFF_NOTICE_KEEP_MS = 30 * 86_400_000;

/** Worker: how many notices were deleted. The worker speaks for no person and can't read the table, so the delete is
 *  the database's own function (0069). */
export async function sweepStaffNotices(deps: NoticeDeps): Promise<number> {
  const before = new Date(deps.clock.now().getTime() - STAFF_NOTICE_KEEP_MS);
  const { rows } = await deps.pool.query<{ n: number }>("SELECT sweep_staff_notices($1) AS n", [before]);
  return rows[0]?.n ?? 0;
}
