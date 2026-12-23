// The staff side of privacy requests (EC-202, PRIV-004). ADMIN only, with a fresh code: the copy is everything we know
// about a person. It goes to the screen once and is never stored or logged; the audit row says who took it and why.
import { AppError, type PrivacyAction, type PrivacyRequestBody, type PrivacyRequestRow, type PrivacyRequests } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import { DELETION_DAYS } from "../account/index.ts";
import { personalCopy } from "../account/index.ts";
import { allowRoles, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { maskEmail } from "../team/index.ts";

export type PrivacyDeps = AdminDeps & { readonly piiKey: Uint8Array };
interface Row { id: string; user_id: string | null; kind: PrivacyRequestRow["kind"]; status: PrivacyRequestRow["status"]; email: string | null; created_at: Date; due_at: Date; completed_at: Date | null; waiting_for: PrivacyRequestRow["waiting_for"] }
const done = (s: Row["status"]) => s === "COMPLETED" || s === "REJECTED";

export async function listPrivacyRequests(deps: PrivacyDeps, actor: AdminActor): Promise<PrivacyRequests> {
  allowRoles(actor, ["ADMIN"]);
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<Row>(
    `SELECT d.id, d.user_id, d.kind, d.status, u.email, d.created_at, d.due_at, d.completed_at,
       CASE WHEN d.kind = 'DELETION' AND d.status NOT IN ('COMPLETED', 'REJECTED') THEN erase_blocker(d.user_id, $1) END AS waiting_for
     FROM data_subject_requests d LEFT JOIN users u ON u.id = d.user_id ORDER BY (d.status IN ('COMPLETED', 'REJECTED')), d.due_at LIMIT 200`, [now]);
  return {
    requests: rows.map((r) => ({
      id: r.id, kind: r.kind, status: r.status, email_masked: r.email ? maskEmail(r.email) : null, created_at: r.created_at.toISOString(), due_at: r.due_at.toISOString(),
      completed_at: r.completed_at?.toISOString() ?? null, overdue: !done(r.status) && r.due_at < now, waiting_for: r.waiting_for,
    })),
  };
}

/** A request that came by email or letter. The person must already have shown they own that email (runbook privacy-requests). */
export async function openAccessRequest(deps: PrivacyDeps, actor: AdminActor, body: PrivacyRequestBody): Promise<PrivacyRequests> {
  allowRoles(actor, ["ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  await inSystemTx(deps.pool, async (tx) => {
    const u = (await tx.query<{ id: string }>("SELECT id FROM users WHERE email = lower($1) AND status <> 'DELETED'", [body.email.trim()])).rows[0];
    if (!u) throw new AppError("NOT_FOUND", "No account has this email");
    const id = uuidv7(now.getTime());
    await tx.query("INSERT INTO data_subject_requests (id, user_id, kind, status, due_at, created_at) VALUES ($1, $2, 'ACCESS', 'VERIFIED', $3, $4)", [id, u.id, new Date(now.getTime() + DELETION_DAYS * 86_400_000), now]);
    await writeAudit(tx, actor, { action: "privacy.open", targetKind: "privacy_request", targetId: id, before: null, after: { kind: "ACCESS", user_id: u.id }, reason: body.reason, now });
  });
  return listPrivacyRequests(deps, actor);
}

async function lockRequest(tx: Parameters<Parameters<typeof inSystemTx>[1]>[0], id: string): Promise<Row & { user_id: string }> {
  const r = (await tx.query<Row>("SELECT id, user_id, kind, status FROM data_subject_requests WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!r?.user_id) throw new AppError("NOT_FOUND", "Request not found");
  if (done(r.status)) throw new AppError("INVALID_TRANSITION", "This request is already finished");
  return { ...r, user_id: r.user_id };
}

/** `data` only for "export". A deletion is finished by the erasure job alone, so nobody can mark one done by hand. */
export async function actOnPrivacyRequest(deps: PrivacyDeps, actor: AdminActor, id: string, a: PrivacyAction): Promise<{ data: Record<string, unknown> }> {
  allowRoles(actor, ["ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  const userId = await inSystemTx(deps.pool, async (tx) => {
    const r = await lockRequest(tx, id);
    if (a.action === "complete" && r.kind === "DELETION") throw new AppError("INVALID_TRANSITION", "DJL Order finishes this one itself once nothing is open");
    const status = a.action === "export" ? "IN_PROGRESS" : a.action === "complete" ? "COMPLETED" : "REJECTED";
    await tx.query("UPDATE data_subject_requests SET status = $2, completed_at = CASE WHEN $2 = 'IN_PROGRESS' THEN NULL ELSE $3::timestamptz END WHERE id = $1", [id, status, now]);
    await writeAudit(tx, actor, { action: `privacy.${a.action}`, targetKind: "privacy_request", targetId: id, before: { status: r.status }, after: { status }, reason: a.reason, now });
    return r.user_id;
  });
  return { data: a.action === "export" ? await personalCopy(deps, userId) : {} };
}
