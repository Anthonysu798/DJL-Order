// Marking notices read (09 §17): some by id, or everything up to an instant. Read marks are the caller's own. An id the
// caller can't see answers 404, the same as one that does not exist, and then nothing is marked at all.
// Not on the audit log: it changes what one person's bell shows and nothing else, and a line per click would bury
// the changes the log is for and use up the person's 60 audited writes a minute (09 §12).
import { AppError, type StaffNoticeRead, type StaffNoticesMarked } from "@maple/contracts";
import { asStaff, countUnread, MINE, READ, type NoticeDeps, type NoticeReader } from "./staffReader.ts";

export async function markStaffNoticesRead(deps: NoticeDeps, reader: NoticeReader, body: StaffNoticeRead): Promise<StaffNoticesMarked> {
  const now = deps.clock.now();
  return asStaff(deps.pool, reader.userId, async (tx) => {
    let marked: number | null;
    if ("ids" in body) {
      const ids = [...new Set(body.ids)];
      const seen = await tx.query<{ n: number }>(`SELECT count(*)::int AS n FROM staff_notices n WHERE n.id = ANY ($3::uuid[]) AND ${MINE}`, [reader.userId, reader.role, ids]);
      if (seen.rows[0]?.n !== ids.length) throw new AppError("NOT_FOUND", "Not found");
      marked = (await tx.query(
        `INSERT INTO staff_notice_reads (notice_id, user_id, read_at) SELECT n.id, $1::uuid, $4::timestamptz FROM staff_notices n
          WHERE n.id = ANY ($3::uuid[]) AND ${MINE} ON CONFLICT DO NOTHING`, [reader.userId, reader.role, ids, now])).rowCount;
    } else {
      marked = (await tx.query(
        `INSERT INTO staff_notice_reads (notice_id, user_id, read_at) SELECT n.id, $1::uuid, $4::timestamptz FROM staff_notices n
          WHERE ${MINE} AND NOT ${READ} AND n.created_at <= $3::timestamptz ON CONFLICT DO NOTHING`, [reader.userId, reader.role, new Date(body.until), now])).rowCount;
    }
    return { marked: marked ?? 0, unread: await countUnread(tx, reader) };
  });
}
