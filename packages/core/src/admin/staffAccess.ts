// Who works here and how they sign in, and the reset for a lost phone or laptop (09 §1, docs/runbooks/admin-mfa.md).
// Always by another ADMIN, after checking the person by voice or face; every ADMIN is told, so one can't do it quietly.
import { AppError, type StaffRow } from "@maple/contracts";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { maskEmail } from "../team/index.ts";
import { allowRoles, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps, type PlatformRole } from "./adminAccess.ts";

interface Row { user_id: string; display_name: string | null; email: string | null; role: PlatformRole; totp: boolean; passkeys: number; locked_until: Date | null; last_seen_at: Date | null }

export async function listStaff(deps: Pick<AdminDeps, "pool" | "clock">, actor: AdminActor): Promise<StaffRow[]> {
  allowRoles(actor, ["ADMIN"]);
  const { rows } = await deps.pool.query<Row>(
    `SELECT r.user_id, u.display_name, u.email, r.role, t.confirmed_at IS NOT NULL AS totp, t.locked_until,
            (SELECT count(*)::int FROM passkeys k WHERE k.user_id = r.user_id AND k.scope = 'STAFF') AS passkeys,
            (SELECT max(s.last_seen_at) FROM web_sessions s WHERE s.user_id = r.user_id AND s.kind = 'ADMIN') AS last_seen_at
       FROM platform_roles r JOIN users u ON u.id = r.user_id LEFT JOIN admin_totp t ON t.user_id = r.user_id
      WHERE r.revoked_at IS NULL ORDER BY r.role, u.display_name NULLS LAST, r.user_id`);
  const now = deps.clock.now();
  return rows.map((r) => ({
    user_id: r.user_id, name: r.display_name, email_masked: r.email ? maskEmail(r.email) : null, role: r.role, is_me: r.user_id === actor.userId, totp: r.totp, passkeys: r.passkeys,
    locked_until: r.locked_until && r.locked_until > now ? r.locked_until.toISOString() : null, last_seen_at: r.last_seen_at?.toISOString() ?? null,
  }));
}

/** Removes every second step and every passkey, and ends every session. The person signs in by email and sets up a new one. */
export async function resetStaffSignIn(deps: Pick<AdminDeps, "pool" | "clock">, actor: AdminActor, userId: string, reason: string): Promise<StaffRow[]> {
  allowRoles(actor, ["ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  if (userId === actor.userId) throw new AppError("ROLE_NOT_ALLOWED", "Another admin has to reset yours.", { reason: "OWN_RESET" });
  await inSystemTx(deps.pool, async (tx) => {
    const staff = await tx.query("SELECT 1 FROM platform_roles WHERE user_id = $1 AND revoked_at IS NULL FOR UPDATE", [userId]);
    if (staff.rowCount === 0) throw new AppError("NOT_FOUND", "Not found");
    // The lost device may hold everything: the old secret and a sign-in passkey together would set it up again. So the
    // secret is erased, not only unconfirmed, and both kinds of passkey go. Coming back starts with the mailbox.
    const { rows: totp } = await tx.query<{ confirmed: boolean }>("DELETE FROM admin_totp WHERE user_id = $1 RETURNING confirmed_at IS NOT NULL AS confirmed", [userId]);
    const { rows: keys } = await tx.query<{ scope: string }>("DELETE FROM passkeys WHERE user_id = $1 RETURNING scope", [userId]);
    const staffKeys = keys.filter((k) => k.scope === "STAFF").length;
    await tx.query("UPDATE platform_roles SET mfa_enrolled_at = NULL WHERE user_id = $1", [userId]);
    await tx.query("UPDATE web_sessions SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL", [userId, now]);
    await writeAudit(tx, actor, { action: "admin.mfa_reset", targetKind: "user", targetId: userId, before: { totp: totp[0]?.confirmed ?? false, passkeys: staffKeys, sign_in_passkeys: keys.length - staffKeys }, after: { totp: false, passkeys: 0, sign_in_passkeys: 0 }, reason, now });
    await enqueueEffect(tx, { topic: "admin.alert", aggregateId: userId, effectKey: `admin-mfa-reset:${userId}:${now.getTime()}`, payload: { template: "admin.mfa_reset", key: userId, scope: actor.userId } });
  });
  return listStaff(deps, actor);
}
