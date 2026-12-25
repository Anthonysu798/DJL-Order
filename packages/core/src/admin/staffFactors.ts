// The second step into the console (ADM-001, SEC-015): a staff passkey or an authenticator code. This file holds what both
// share: who may set one up, and the ADMIN session either of them opens.
import { AppError } from "@maple/contracts";
import type { PoolClient } from "pg";
import { openSession, type AuthCrypto, type IdentityPolicy, type SessionKind } from "../identity/index.ts";
import { listPasskeyRows, type PasskeyCrypto } from "../passkeys/index.ts";
import { assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps, type PlatformRole } from "./adminAccess.ts";

export interface AdminMfaDeps extends AdminDeps {
  readonly piiKey: Uint8Array;
  readonly crypto: Pick<AuthCrypto, "issueSessionToken">;
  readonly policy: IdentityPolicy;
  readonly passkeys: PasskeyCrypto;
}
/** The signed-in person before the second step: any web session except a shared device. `userAgent` is the request's
 *  header as received; with `ip` it is what the ADMIN session remembers about where it was opened (SEC-013). */
export type MfaCaller = Omit<AdminActor, "role"> & { readonly sessionKind: SessionKind; readonly userAgent: string | null };
export interface Factors { readonly totp: boolean; readonly passkeys: number }

/** The role is needed before MFA counts, so this ignores mfa_enrolled_at. No role → 404, as if /admin did not exist.
 *  Locks the row: everything that changes how one person signs in runs one at a time. */
export async function requireStaff(tx: PoolClient, userId: string): Promise<PlatformRole> {
  const { rows } = await tx.query<{ role: PlatformRole }>("SELECT role FROM platform_roles WHERE user_id = $1 AND revoked_at IS NULL FOR UPDATE", [userId]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Not found");
  return rows[0].role;
}

export async function readFactors(tx: PoolClient, userId: string): Promise<Factors> {
  const { rows } = await tx.query<{ totp: boolean }>("SELECT EXISTS (SELECT 1 FROM admin_totp WHERE user_id = $1 AND confirmed_at IS NOT NULL) AS totp", [userId]);
  return { totp: rows[0]?.totp ?? false, passkeys: (await listPasskeyRows(tx, userId, "STAFF")).length };
}

/** The first one needs a fresh email sign-in. Once there is one, only a session it opened may add another: otherwise
 *  someone with the person's mailbox could add their own and walk around the one that exists. */
export function assertMayEnrol(caller: MfaCaller, role: PlatformRole, factors: Factors, now: Date): void {
  if ((factors.totp || factors.passkeys > 0) && caller.sessionKind !== "ADMIN") throw new AppError("STEP_UP_REQUIRED", "Confirm it's you with your second step first.");
  assertRecentAdminAuth({ ...caller, role }, now);
}

/** Ends the session that asked and opens the console's own (8 h, 30 min idle). Every one leaves `auth.admin_session`:
 *  which second step passed, and whether it renewed a console session (a step-up) or came from an email sign-in.
 *  `enrolment` is the extra row for the first use of a new factor. */
export async function openAdminSession(
  tx: PoolClient, deps: AdminMfaDeps, caller: MfaCaller,
  s: { role: PlatformRole; factor: "totp" | "passkey"; enrolment: "admin.totp_confirmed" | "admin.passkey_added" | null; sessionHashHex: string; now: Date },
): Promise<{ token: string; expiresAt: Date }> {
  await tx.query("UPDATE platform_roles SET mfa_enrolled_at = COALESCE(mfa_enrolled_at, $2) WHERE user_id = $1", [caller.userId, s.now]);
  await tx.query("UPDATE web_sessions SET revoked_at = $2 WHERE token_hash = decode($1, 'hex') AND user_id = $3 AND revoked_at IS NULL", [s.sessionHashHex, s.now, caller.userId]);
  const { id, token, expiresAt } = await openSession(tx, deps, deps.policy, { userId: caller.userId, kind: "ADMIN", now: s.now, device: { userAgent: caller.userAgent, ip: caller.ip } });
  const actor = { userId: caller.userId, role: s.role, requestId: caller.requestId, ip: caller.ip, recentAuthAt: caller.recentAuthAt };
  if (s.enrolment) await writeAudit(tx, actor, { action: s.enrolment, targetKind: "user", targetId: caller.userId, before: null, after: null, reason: null, now: s.now });
  await writeAudit(tx, actor, { action: "auth.admin_session", targetKind: "session", targetId: id, before: null, after: { factor: s.factor, step_up: caller.sessionKind === "ADMIN" }, reason: null, now: s.now });
  return { token, expiresAt };
}
