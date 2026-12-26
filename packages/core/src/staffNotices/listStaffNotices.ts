// The bell's list (09 §17): what is addressed to the caller or their role, newest first, 30 at a time. The store's name
// and the order's code are looked up here; a notice stores neither. No customer's name or words are read at all.
import type { StaffNotice, StaffNoticePage, StaffNoticeQuery } from "@maple/contracts";
import { asStaff, countUnread, MINE, READ, type NoticeDeps, type NoticeReader } from "./staffReader.ts";

const PAGE = 30;
interface Row {
  id: string; kind: StaffNotice["kind"]; created_at: Date; target_id: string | null; target_key: string | null; read: boolean;
  order_id: string | null; short_code: string | null; store_name: string | null; exception_type: StaffNotice["exception_type"]; case_category: StaffNotice["case_category"]; urgent: boolean;
}

const LIST = `SELECT n.id, n.kind, n.created_at, n.target_id, n.target_key, ${READ} AS read,
    COALESCE(x.order_id, c.order_id) AS order_id, o.short_code, s.name AS store_name, x.type AS exception_type, c.category AS case_category,
    COALESCE(x.severity = 'P0', c.priority = 'URGENT', false) AS urgent
  FROM staff_notices n
  LEFT JOIN order_exceptions x ON n.kind = 'EXCEPTION_OPENED' AND x.id = n.target_id
  LEFT JOIN support_cases c ON n.kind IN ('CASE_OPENED', 'CASE_REPLIED') AND c.id = n.target_id
  LEFT JOIN fee_policy_proposals f ON n.kind = 'FEE_PROPOSED' AND f.id = n.target_id
  LEFT JOIN orders o ON o.id = COALESCE(x.order_id, c.order_id)
  LEFT JOIN stores s ON s.id = COALESCE(x.store_id, c.store_id, f.store_id, CASE WHEN n.kind = 'STORE_SUBMITTED' THEN n.target_id END)
  WHERE ${MINE} AND ($3::boolean IS NOT TRUE OR NOT ${READ}) AND ($4::timestamptz IS NULL OR (n.created_at, n.id) < ($4, $5::uuid))
  ORDER BY n.created_at DESC, n.id DESC LIMIT ${PAGE + 1}`;

const wire = (r: Row): StaffNotice => ({
  id: r.id, kind: r.kind, created_at: r.created_at.toISOString(), read: r.read, target_id: r.target_id, target_key: r.target_key,
  order_id: r.order_id, short_code: r.short_code, store_name: r.store_name?.slice(0, 120) ?? null, exception_type: r.exception_type, case_category: r.case_category, urgent: r.urgent,
});

/** `1798000000000.<id>`: the time and id of the last notice of the page before (the contract checked its shape). */
function cursor(before: string | undefined): [Date | null, string | null] {
  if (!before) return [null, null];
  const dot = before.indexOf(".");
  return [new Date(Number(before.slice(0, dot))), before.slice(dot + 1)];
}

export async function listStaffNotices(deps: Pick<NoticeDeps, "pool">, reader: NoticeReader, q: StaffNoticeQuery): Promise<StaffNoticePage> {
  const [at, id] = cursor(q.before);
  return asStaff(deps.pool, reader.userId, async (tx) => {
    const { rows } = await tx.query<Row>(LIST, [reader.userId, reader.role, q.view === "UNREAD", at, id]);
    const last = rows.length > PAGE ? rows[PAGE - 1] : undefined;
    return {
      notices: rows.slice(0, PAGE).map(wire), unread: await countUnread(tx, reader),
      next: last ? `${last.created_at.getTime()}.${last.id}` : null,
    };
  });
}
