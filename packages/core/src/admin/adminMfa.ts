// Authenticator codes as the second step (ADM-001, 09 §1). A person with a platform role signs in by email, then proves a
// code (or a passkey, staffPasskeys.ts); only that opens an ADMIN session. Codes work once, five misses lock the factor (15 minutes, doubling up to a day; every ADMIN is told), and the secret is stored
// encrypted. A confirmed factor cannot be replaced here: another ADMIN resets it (docs/runbooks/admin-mfa.md).
import { AppError } from "@maple/contracts";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { decryptPii, encryptPii } from "../pii/index.ts";
import { writeAudit, type PlatformRole } from "./adminAccess.ts";
import { noteSecondStepLocked, noteWrongSecondStep } from "./signInTrail.ts";
import { assertMayEnrol, openAdminSession, readFactors, requireStaff, type AdminMfaDeps, type Factors, type MfaCaller } from "./staffFactors.ts";
import { matchTotpStep, newTotpSecret, otpauthUri } from "./totp.ts";

export const TOTP_MAX_FAILURES = 5;
export const TOTP_LOCK_MS = 15 * 60_000;
export const TOTP_LOCK_MAX_MS = 24 * 60 * 60_000;
const lockMs = (earlier: number) => Math.min(TOTP_LOCK_MS * 2 ** Math.min(earlier, 10), TOTP_LOCK_MAX_MS);

interface TotpRow { secret_enc: Buffer; confirmed_at: Date | null; last_step: string; failed_attempts: number; locked_until: Date | null; locks_in_a_row: number }

const readTotp = async (tx: PoolClient, userId: string) =>
  (await tx.query<TotpRow>("SELECT secret_enc, confirmed_at, last_step, failed_attempts, locked_until, locks_in_a_row FROM admin_totp WHERE user_id = $1 FOR UPDATE", [userId])).rows[0] ?? null;

export async function adminMfaStatus(deps: AdminMfaDeps, userId: string): Promise<Factors & { role: PlatformRole; enrolled: boolean }> {
  return inSystemTx(deps.pool, async (tx) => {
    const role = await requireStaff(tx, userId);
    const f = await readFactors(tx, userId);
    return { role, ...f, enrolled: f.totp || f.passkeys > 0 };
  });
}

/** Returns the secret once, for the authenticator app. Calling again before confirming replaces it. */
export async function startAdminTotp(deps: AdminMfaDeps, caller: MfaCaller): Promise<{ secret: string; otpauth_uri: string }> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const role = await requireStaff(tx, caller.userId);
    const factors = await readFactors(tx, caller.userId);
    if (factors.totp) throw new AppError("INVALID_TRANSITION", "An authenticator is already set up. Ask another admin to reset it.");
    assertMayEnrol(caller, role, factors, now);
    const secret = newTotpSecret();
    await tx.query(
      `INSERT INTO admin_totp (user_id, secret_enc, created_at) VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET secret_enc = EXCLUDED.secret_enc, last_step = 0, created_at = EXCLUDED.created_at`, [caller.userId, encryptPii(deps.piiKey, secret), now]);
    await writeAudit(tx, { ...caller, role }, { action: "admin.totp_started", targetKind: "user", targetId: caller.userId, before: null, after: null, reason: null, now });
    return { secret, otpauth_uri: otpauthUri(secret) };
  });
}

type Attempt = { ok: true; token: string; expiresAt: Date } | { ok: false; reason: "LOCKED"; retryAfterMs: number } | { ok: false; reason: "WRONG_CODE" | "NOT_SET_UP" };

/** Also used for step-up: a new code opens a fresh ADMIN session, and the session that asked ends. */
export async function verifyAdminTotp(deps: AdminMfaDeps, caller: MfaCaller, code: string, sessionHashHex: string): Promise<{ token: string; expiresAt: Date }> {
  const r = await inSystemTx(deps.pool, (tx) => attempt(tx, deps, caller, code, sessionHashHex)); // a miss commits before the error
  if (r.ok) return r;
  if (r.reason === "LOCKED") throw new AppError("RATE_LIMITED", "Too many wrong codes. Try again later.", { retry_after_s: Math.ceil(r.retryAfterMs / 1000) });
  throw new AppError("OTP_INVALID", "That code is not right. Use the newest code in your authenticator app.", { reason: r.reason });
}

/** Guessing needs the person's email sign-in first, so a lock means that may be in someone else's hands: tell the ADMINs.
 *  Each miss and each lock is on the audit log (signInTrail.ts), in the transaction that counts it. */
async function miss(tx: PoolClient, caller: MfaCaller, t: TotpRow, now: Date): Promise<Attempt> {
  const userId = caller.userId;
  await noteWrongSecondStep(tx, caller, { factor: "totp", failed: t.failed_attempts + 1 }, now);
  if (t.failed_attempts + 1 < TOTP_MAX_FAILURES) {
    await tx.query("UPDATE admin_totp SET failed_attempts = failed_attempts + 1 WHERE user_id = $1", [userId]);
    return { ok: false, reason: "WRONG_CODE" };
  }
  const ms = lockMs(t.locks_in_a_row);
  await tx.query("UPDATE admin_totp SET failed_attempts = 0, locked_until = $2, locks_in_a_row = LEAST(locks_in_a_row + 1, 100) WHERE user_id = $1", [userId, new Date(now.getTime() + ms)]);
  await enqueueEffect(tx, { topic: "admin.alert", aggregateId: userId, effectKey: `admin-locked:${userId}:${now.getTime()}`,
    payload: { template: "admin.locked", key: userId, scope: String(ms / 60_000) } });
  await noteSecondStepLocked(tx, caller, { factor: "totp", minutes: ms / 60_000 }, now);
  return { ok: false, reason: "LOCKED", retryAfterMs: ms };
}

async function attempt(tx: PoolClient, deps: AdminMfaDeps, caller: MfaCaller, code: string, sessionHashHex: string): Promise<Attempt> {
  const now = deps.clock.now();
  const role = await requireStaff(tx, caller.userId);
  const t = await readTotp(tx, caller.userId);
  if (!t) return { ok: false, reason: "NOT_SET_UP" };
  if (t.locked_until && t.locked_until > now) return { ok: false, reason: "LOCKED", retryAfterMs: t.locked_until.getTime() - now.getTime() };
  // The first code finishes enrolment, so it needs what starting it needed: a passkey may have been added in between.
  if (!t.confirmed_at) assertMayEnrol(caller, role, await readFactors(tx, caller.userId), now);
  const step = matchTotpStep(decryptPii(deps.piiKey, t.secret_enc), code, now, BigInt(t.last_step));
  if (step === null) return miss(tx, caller, t, now);
  await tx.query("UPDATE admin_totp SET confirmed_at = COALESCE(confirmed_at, $2), last_step = $3, failed_attempts = 0, locked_until = NULL, locks_in_a_row = 0 WHERE user_id = $1",
    [caller.userId, now, step.toString()]);
  const session = await openAdminSession(tx, deps, caller, { role, factor: "totp", enrolment: t.confirmed_at ? null : "admin.totp_confirmed", sessionHashHex, now });
  return { ok: true, ...session };
}
