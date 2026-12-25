// Who is staff (09 §1, §12): an ADMIN gives a role, changes it or takes it away. Each needs a second step ≤ 5 min old and a
// reason, is audited in the same transaction, and every ADMIN is emailed, so nobody does it quietly. The person is
// emailed too: what changed and who to ask, without the typed reason. Nobody changes their own role, and the console
// never loses its last ADMIN. Roles are read on every request: a change works at once.
import { AppError, type StaffGrantBody, type StaffRow } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import type { AuthCrypto } from "../identity/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { addStaffNotice } from "../staffNotices/index.ts";
import { allowRoles, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps, type PlatformRole } from "./adminAccess.ts";
import { listStaff } from "./staffAccess.ts";

type Deps = Pick<AdminDeps, "pool" | "clock">;
export type StaffGrantDeps = Deps & { readonly crypto: Pick<AuthCrypto, "normalizeEmail" | "destinationHash"> };
type Change = "granted" | "role_changed" | "revoked";

const ownRole = () => new AppError("ROLE_NOT_ALLOWED", "Another admin has to change yours.", { reason: "OWN_ROLE" });

/** Every ADMIN row, locked in one order: two admins acting on each other run one after the other, and the second sees
 *  what the first did. The caller's role was read before this transaction, so it is checked again here. */
async function lockAdmins(tx: PoolClient): Promise<string[]> {
  const { rows } = await tx.query<{ user_id: string }>("SELECT user_id FROM platform_roles WHERE role = 'ADMIN' AND revoked_at IS NULL ORDER BY user_id FOR UPDATE");
  return rows.map((r) => r.user_id);
}
function stillAdmin(admins: readonly string[], actor: AdminActor): void {
  if (!admins.includes(actor.userId)) throw new AppError("ROLE_NOT_ALLOWED", "Your role cannot do this");
}

async function lockStaff(tx: PoolClient, userId: string): Promise<PlatformRole> {
  const { rows } = await tx.query<{ role: PlatformRole }>("SELECT role FROM platform_roles WHERE user_id = $1 AND revoked_at IS NULL FOR UPDATE", [userId]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Not found");
  return rows[0].role;
}

/** A second step belongs to the role it was set up for. Without the role, or before a new one, none is kept; the
 *  person's own sign-in passkeys (a restaurant's dashboard) are theirs and stay. */
async function dropStaffFactors(tx: PoolClient, userId: string): Promise<void> {
  await tx.query("DELETE FROM admin_totp WHERE user_id = $1", [userId]);
  await tx.query("DELETE FROM passkeys WHERE user_id = $1 AND scope = 'STAFF'", [userId]);
}

/** The alert has its own template per change; until a language has that text, the switch template says it in general words.
 *  The person concerned gets their own email (notifications/sendStaffNotice.ts): sent after commit, once per change. */
async function tellAdmins(tx: PoolClient, actor: AdminActor, change: Change, userId: string, role: PlatformRole, now: Date): Promise<void> {
  await enqueueEffect(tx, {
    topic: "admin.alert", aggregateId: userId, effectKey: `staff-${change}:${userId}:${now.getTime()}`,
    payload: { template: `admin.staff_${change}`, fallback: change === "revoked" ? "admin.switch_off" : "admin.switch_on", key: `staff.role:${role}`, scope: userId, actor: actor.userId },
  });
  // 09 §17: the admins' bell, and the person's own once they have a role to read it with.
  const kind = ({ granted: "STAFF_GRANTED", role_changed: "STAFF_ROLE_CHANGED", revoked: "STAFF_REVOKED" } as const)[change];
  await addStaffNotice(tx, { kind, targetId: userId, targetKey: role, actorId: actor.userId, eventKey: `staff-${change}:${userId}:${now.getTime()}`, now });
  if (change !== "revoked") await addStaffNotice(tx, { kind: "ROLE_YOURS", userId, targetKey: role, eventKey: `role-yours:${change}:${userId}:${now.getTime()}`, now });
  await enqueueEffect(tx, {
    topic: "admin.alert", aggregateId: userId, effectKey: `staff-notice-${change}:${userId}:${now.getTime()}`,
    payload: { template: `admin.staff_${change}_you`, key: role, scope: userId },
  });
}

/** The account this address signs in to, made if there is none: no name (the person adds it), the admin's language. */
async function accountFor(tx: PoolClient, deps: StaffGrantDeps, actor: AdminActor, email: string, now: Date): Promise<{ userId: string; created: boolean }> {
  const active = async () => (await tx.query<{ id: string | null }>("SELECT auth_user_id_for_email($1) AS id", [email])).rows[0]?.id ?? null;
  const found = await active();
  if (found) return { userId: found, created: false };
  const hash = deps.crypto.destinationHash(email);
  const notActive = new AppError("INVALID_TRANSITION", "This account can't be given a role: it is locked or being deleted.", { reason: "ACCOUNT_NOT_ACTIVE" });
  if ((await tx.query("SELECT 1 FROM users WHERE (email = $1 OR email_hash = $2) AND status <> 'DELETED'", [email, hash])).rowCount) throw notActive;
  const userId = uuidv7(now.getTime());
  const made = await tx.query(
    `INSERT INTO users (id, auth_subject, email, email_hash, locale, created_at, updated_at)
     VALUES ($1, $2, $3, $4, COALESCE((SELECT locale FROM users WHERE id = $5), 'en-CA'), $6, $6) ON CONFLICT DO NOTHING`, [userId, `maple-otp|${userId}`, email, hash, actor.userId, now]);
  if (made.rowCount === 1) return { userId, created: true };
  const raced = await active(); // someone signed up with this address a moment ago
  if (!raced) throw notActive;
  return { userId: raced, created: false };
}

export async function grantStaffRole(deps: StaffGrantDeps, actor: AdminActor, body: StaffGrantBody): Promise<StaffRow[]> {
  allowRoles(actor, ["ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  const email = deps.crypto.normalizeEmail(body.email);
  if (!email) throw new AppError("VALIDATION_FAILED", "Enter a valid email address", { fields: [{ path: "email", code: "invalid_format" }] });
  await inSystemTx(deps.pool, async (tx) => {
    stillAdmin(await lockAdmins(tx), actor);
    const { userId, created } = await accountFor(tx, deps, actor, email, now);
    if (userId === actor.userId) throw ownRole();
    const old = (await tx.query<{ role: PlatformRole; revoked: boolean }>("SELECT role, revoked_at IS NOT NULL AS revoked FROM platform_roles WHERE user_id = $1 FOR UPDATE", [userId])).rows[0] ?? null;
    if (old && !old.revoked) throw new AppError("INVALID_TRANSITION", "This person already has a role. Change it instead.", { reason: "ALREADY_STAFF" });
    await dropStaffFactors(tx, userId);
    // mfa_enrolled_at NULL: the role counts only once the person has set up a second step at their first sign-in.
    await tx.query(
      `INSERT INTO platform_roles (user_id, role, mfa_enrolled_at, granted_by, granted_at, revoked_at) VALUES ($1, $2, NULL, $3, $4, NULL)
       ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, mfa_enrolled_at = NULL, granted_by = EXCLUDED.granted_by, granted_at = EXCLUDED.granted_at, revoked_at = NULL`,
      [userId, body.role, actor.userId, now]);
    await writeAudit(tx, actor, { action: "staff.grant", targetKind: "user", targetId: userId, before: old ? { role: old.role, revoked: true } : null, after: { role: body.role, new_account: created }, reason: body.reason, now });
    await tellAdmins(tx, actor, "granted", userId, body.role, now);
  });
  return listStaff(deps, actor);
}

/** Asking for the role the person already has changes nothing and writes nothing. */
export async function changeStaffRole(deps: Deps, actor: AdminActor, userId: string, role: PlatformRole, reason: string): Promise<StaffRow[]> {
  allowRoles(actor, ["ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  if (userId === actor.userId) throw ownRole();
  await inSystemTx(deps.pool, async (tx) => {
    const admins = await lockAdmins(tx);
    const before = await lockStaff(tx, userId);
    if (before === "ADMIN" && role !== "ADMIN") keepsAnAdmin(admins, userId);
    stillAdmin(admins, actor);
    if (before === role) return;
    await tx.query("UPDATE platform_roles SET role = $2 WHERE user_id = $1", [userId, role]);
    await writeAudit(tx, actor, { action: "staff.role", targetKind: "user", targetId: userId, before: { role: before }, after: { role }, reason, now });
    await tellAdmins(tx, actor, "role_changed", userId, role, now);
  });
  return listStaff(deps, actor);
}

/** Ends the role, every session and the staff second step. The same person can be given a role again later. */
export async function revokeStaffRole(deps: Deps, actor: AdminActor, userId: string, reason: string): Promise<StaffRow[]> {
  allowRoles(actor, ["ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  if (userId === actor.userId) throw ownRole();
  await inSystemTx(deps.pool, async (tx) => {
    const admins = await lockAdmins(tx);
    const before = await lockStaff(tx, userId);
    if (before === "ADMIN") keepsAnAdmin(admins, userId);
    stillAdmin(admins, actor);
    await tx.query("UPDATE platform_roles SET revoked_at = $2, mfa_enrolled_at = NULL WHERE user_id = $1", [userId, now]);
    await dropStaffFactors(tx, userId);
    await tx.query("UPDATE web_sessions SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL", [userId, now]);
    await writeAudit(tx, actor, { action: "staff.revoke", targetKind: "user", targetId: userId, before: { role: before }, after: { role: null }, reason, now });
    await tellAdmins(tx, actor, "revoked", userId, before, now);
  });
  return listStaff(deps, actor);
}

function keepsAnAdmin(admins: readonly string[], leaving: string): void {
  if (admins.some((id) => id !== leaving)) return;
  throw new AppError("INVALID_TRANSITION", "The console needs at least one admin. Make someone else an admin first.", { reason: "LAST_ADMIN" });
}
