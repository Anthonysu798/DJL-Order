// Reads behind the support inbox and case page (09 §5). System pool: only the audited staff services call these.
import { AppError, type SupportCaseRow } from "@maple/contracts";
import type { PoolClient } from "pg";
import type { AdminActor } from "../admin/index.ts";

export interface CaseDbRow {
  id: string; order_id: string | null; short_code: string | null; store_id: string | null; store_name: string | null; category: SupportCaseRow["category"];
  priority: SupportCaseRow["priority"]; status: SupportCaseRow["status"]; channel: string; created_at: Date; assigned_to: string | null; version: number;
  description: string | null; last_at: Date | null; last_author: "CUSTOMER" | "STAFF" | null; running: boolean | null;
}

export const CASE_ROLES = ["SUPPORT", "OPS", "ADMIN"] as const;
const FINISHED = "('COMPLETED', 'CANCELED', 'REJECTED', 'EXPIRED')";
/** The last word in the customer's thread decides whether we owe an answer; notes and restaurant messages don't. */
export const CASE_SELECT = `SELECT c.id, c.order_id, o.short_code, c.store_id, s.name AS store_name, c.category, c.priority, c.status, c.channel, c.created_at, c.assigned_to,
    c.version, c.description, m.created_at AS last_at, m.author AS last_author, o.fulfillment_status NOT IN ${FINISHED} AS running
  FROM support_cases c LEFT JOIN orders o ON o.id = c.order_id LEFT JOIN stores s ON s.id = c.store_id
  LEFT JOIN LATERAL (SELECT created_at, author FROM support_messages WHERE case_id = c.id AND thread = 'CUSTOMER' ORDER BY created_at DESC, id DESC LIMIT 1) m ON true`;
export const RUNNING = `o.fulfillment_status NOT IN ${FINISHED}`;

export const isDone = (status: CaseDbRow["status"]) => status === "RESOLVED" || status === "CLOSED";

export function caseView(c: CaseDbRow, actor: AdminActor): SupportCaseRow {
  return {
    id: c.id, order_id: c.order_id, short_code: c.short_code, store_name: c.store_name, category: c.category, priority: c.priority, status: c.status, channel: c.channel,
    created_at: c.created_at.toISOString(), last_message_at: c.last_at?.toISOString() ?? null, needs_reply: !isDone(c.status) && c.last_author !== "STAFF",
    assigned: c.assigned_to !== null, assigned_to_me: c.assigned_to === actor.userId, order_running: c.running ?? false, version: c.version,
  };
}

/** Locks the order first, then the case: the order every other writer uses, so two of them never wait on each other. */
export async function lockCase(tx: PoolClient, id: string): Promise<CaseDbRow> {
  await tx.query("SELECT 1 FROM orders WHERE id = (SELECT order_id FROM support_cases WHERE id = $1) FOR UPDATE", [id]);
  await tx.query("SELECT 1 FROM support_cases WHERE id = $1 FOR UPDATE", [id]);
  return readCase(tx, id);
}

export async function readCase(tx: PoolClient, id: string): Promise<CaseDbRow> {
  const { rows } = await tx.query<CaseDbRow>(`${CASE_SELECT} WHERE c.id = $1`, [id]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Case not found");
  return rows[0];
}
