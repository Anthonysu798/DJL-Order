// Audit log viewer and CSV export (09 §1). ADMIN only. Rows hold ids and facts, never customer details (writeAudit).
// The address a change came from is shown here and nowhere else. The export needs a second step ≤ 5 min old.
import { auditWindow, type AuditPage, type AuditQuery, type AuditRow } from "@maple/contracts";
import { csvRow } from "../figures/index.ts";
import { allowRoles, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "./adminAccess.ts";
import { inSystemTx } from "../payments/index.ts";

const PAGE = 50;
export const AUDIT_EXPORT_ROWS = 5_000;
interface Row { id: string; occurred_at: Date; actor_kind: string; actor: string | null; actor_ip: string | null; action: string; target_kind: string; target_id: string | null; reason: string | null; before: unknown; after: unknown; request_id: string }

/** `_` and `%` in what was typed are letters here, not wildcards. */
const prefix = (v: string | undefined) => (v ? `${v.replace(/[\\%_]/g, "\\$&")}%` : null);

async function read(deps: AdminDeps, q: AuditQuery, limit: number): Promise<Row[]> {
  const { from, before } = auditWindow(q);
  const { rows } = await deps.pool.query<Row>(
    `SELECT a.id::text AS id, a.occurred_at, a.actor_kind, COALESCE(u.email, a.actor_id) AS actor, host(a.actor_ip) AS actor_ip, a.action, a.target_kind, a.target_id, a.reason, a.before, a.after, a.request_id
       FROM audit_log a LEFT JOIN users u ON a.actor_kind = 'ADMIN' AND u.id::text = a.actor_id
      WHERE ($1::text IS NULL OR a.action LIKE $1) AND ($2::text IS NULL OR a.target_id LIKE $2 OR a.target_kind LIKE $2)
        AND ($3::text IS NULL OR a.actor_id LIKE $3 OR lower(u.email) LIKE lower($3)) AND ($4::bigint IS NULL OR a.id < $4)
        AND ($6::timestamptz IS NULL OR a.occurred_at >= $6) AND ($7::timestamptz IS NULL OR a.occurred_at < $7)
      ORDER BY a.id DESC LIMIT $5`, [prefix(q.action), prefix(q.target), prefix(q.actor), q.before ?? null, limit, from, before]);
  return rows;
}

const text = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v).slice(0, 4_000));
const wire = (r: Row): AuditRow => ({
  id: r.id, at: r.occurred_at.toISOString(), actor_kind: r.actor_kind, actor: r.actor?.slice(0, 80) ?? null, actor_ip: r.actor_ip, action: r.action.slice(0, 80), target_kind: r.target_kind.slice(0, 40), target_id: r.target_id?.slice(0, 80) ?? null,
  reason: r.reason?.slice(0, 1_000) ?? null, before: text(r.before), after: text(r.after), request_id: r.request_id.slice(0, 80),
});

export async function readAuditLog(deps: AdminDeps, actor: AdminActor, q: AuditQuery): Promise<AuditPage> {
  allowRoles(actor, ["ADMIN"]);
  const rows = await read(deps, q, PAGE + 1);
  return { rows: rows.slice(0, PAGE).map(wire), next: rows.length > PAGE ? rows[PAGE - 1]?.id ?? null : null };
}

/** Taking the log out of the console is itself on the log. */
export async function exportAuditLog(deps: AdminDeps, actor: AdminActor, q: AuditQuery): Promise<string> {
  allowRoles(actor, ["ADMIN"]);
  assertRecentAdminAuth(actor, deps.clock.now());
  const rows = await read(deps, q, AUDIT_EXPORT_ROWS);
  await inSystemTx(deps.pool, (tx) => writeAudit(tx, actor, { action: "audit.export", targetKind: "audit_log", targetId: "export", before: null, after: { ...q, rows: rows.length }, reason: null, now: deps.clock.now() }));
  const head = ["id", "at", "actor_kind", "actor", "actor_ip", "action", "target_kind", "target_id", "reason", "before", "after", "request_id"] as const;
  return [csvRow([...head]), ...rows.map(wire).map((r) => csvRow(head.map((k) => r[k] ?? "")))].join("");
}
