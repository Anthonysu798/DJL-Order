// The signed-in customer's account (07 UX-008): who they are, a copy of their data, and the request to delete it
// (PRIV-004/005). Copy and deletion need a recent sign-in: a borrowed or forgotten session must not reach them.
import { AppError, type AccountView, type DeletionResult, type LocaleCodeValue } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import type { ClientBase } from "pg";
import { customerDbContext, type CommerceDeps } from "../cart/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { maskEmail } from "../team/index.ts";
import { personalCopy } from "./personalCopy.ts";

export const ACCOUNT_RECENT_AUTH_MS = 10 * 60_000;
export const DELETION_DAYS = 30;
const DAY_MS = 86_400_000;

/** Lasting or private things need a sign-in of the last ten minutes: a borrowed or forgotten session must not reach them. */
export function assertRecent(recentAuthAt: Date, now: Date): void {
  if (now.getTime() - recentAuthAt.getTime() > ACCOUNT_RECENT_AUTH_MS) throw new AppError("STEP_UP_REQUIRED", "Sign in again to do this.");
}

async function openDeletion(tx: ClientBase, userId: string): Promise<DeletionResult | null> {
  const { rows } = await tx.query<{ created_at: Date; due_at: Date }>(
    `SELECT created_at, due_at FROM data_subject_requests WHERE user_id = $1 AND kind = 'DELETION' AND status NOT IN ('COMPLETED', 'REJECTED')
      ORDER BY created_at LIMIT 1`, [userId]);
  return rows[0] ? { requested_at: rows[0].created_at.toISOString(), due_at: rows[0].due_at.toISOString() } : null;
}

export async function getAccount(deps: Pick<CommerceDeps, "pool">, userId: string): Promise<AccountView> {
  return withActor(deps.pool, customerDbContext({ kind: "user", userId }), async (tx) => {
    const u = (await tx.query<{ display_name: string | null; email: string | null; locale: LocaleCodeValue; marketing: boolean }>(
      "SELECT display_name, email, locale, marketing_opt_in_at IS NOT NULL AS marketing FROM users WHERE id = $1", [userId])).rows[0];
    if (!u) throw new AppError("NOT_FOUND", "Account not found");
    return { name: u.display_name, email_masked: u.email ? maskEmail(u.email) : null, locale: u.locale, marketing_email: u.marketing, deletion: await openDeletion(tx, userId) };
  });
}

/** Their own copy, after a recent sign-in. */
export async function exportAccount(deps: CommerceDeps, userId: string, recentAuthAt: Date): Promise<Record<string, unknown>> {
  assertRecent(recentAuthAt, deps.clock.now());
  return personalCopy(deps, userId);
}

/** Records the request once, tells the admins, and says by when it is done. A running order doesn't stop it: the erasure
 *  job waits until a week after the last order (EC-200). Order and tax records stay 7 years without the name (PRIV-005). */
export async function requestDeletion(deps: Pick<CommerceDeps, "pool" | "clock">, userId: string, recentAuthAt: Date): Promise<DeletionResult> {
  const now = deps.clock.now();
  assertRecent(recentAuthAt, now);
  return withActor(deps.pool, customerDbContext({ kind: "user", userId }), async (tx) => {
    await tx.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [userId]); // two taps make one request
    const already = await openDeletion(tx, userId);
    if (already) return already;
    const id = uuidv7(now.getTime());
    const due = new Date(now.getTime() + DELETION_DAYS * DAY_MS);
    await tx.query("INSERT INTO data_subject_requests (id, user_id, kind, due_at, created_at) VALUES ($1, $2, 'DELETION', $3, $4)", [id, userId, due, now]);
    await enqueueEffect(tx, { topic: "admin.alert", aggregateId: id, effectKey: `deletion.alert:${id}`, payload: { template: "admin.deletion", key: id, scope: due.toISOString().slice(0, 10) } });
    return { requested_at: now.toISOString(), due_at: due.toISOString() };
  });
}
