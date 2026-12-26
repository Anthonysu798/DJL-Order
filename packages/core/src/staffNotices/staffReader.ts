// Reading the inbox (09 §17). Admin services use the system pool, which sees every row of every other table. These two
// tables ask who is reading: the transaction names the person, and the database shows only what is addressed to them
// or to the role platform_roles holds for them (0069). The queries filter the same way themselves; either one alone
// would do, and neither is trusted alone.
import type { Clock } from "@maple/domain";
import type { Pool, PoolClient } from "pg";
import type { StaffNoticeRole } from "./addStaffNotice.ts";

/** The signed-in member of staff: `AdminActor` fits. */
export interface NoticeReader { readonly userId: string; readonly role: StaffNoticeRole }
export interface NoticeDeps { readonly pool: Pool; readonly clock: Clock }

/** `$1` the reader's id, `$2` their role. */
export const MINE = "(n.user_id = $1 OR $2 = ANY (n.roles))";
/** What the reader did themselves counts as read from the start. */
export const READ = "(COALESCE(n.actor_id = $1, false) OR EXISTS (SELECT 1 FROM staff_notice_reads r WHERE r.notice_id = n.id AND r.user_id = $1))";
/** The bell shows "99+" from here on; nobody needs the exact number. */
export const UNREAD_CAP = 100;

/** One transaction that speaks for this person. Commits on success, rolls back on any error. */
export async function asStaff<T>(pool: Pool, userId: string, fn: (tx: PoolClient) => Promise<T>): Promise<T> {
  const tx = await pool.connect();
  try {
    await tx.query("BEGIN");
    await tx.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await fn(tx);
    await tx.query("COMMIT");
    return result;
  } catch (error) {
    await tx.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    tx.release();
  }
}

export async function countUnread(tx: PoolClient, reader: NoticeReader): Promise<number> {
  const { rows } = await tx.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM (SELECT 1 FROM staff_notices n WHERE ${MINE} AND NOT ${READ} LIMIT ${UNREAD_CAP}) q`, [reader.userId, reader.role]);
  return rows[0]?.n ?? 0;
}
