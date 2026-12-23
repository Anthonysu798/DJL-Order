// The store's alert numbers (08 §6): who is texted when orders wait, are missed, or the store pauses itself (MRC-009).
// A number joins after a code texted to it was typed in, so a restaurant can't sign a stranger up for texts. Sealed at rest; only the last four digits ever leave this file. MANAGER+ may read and change them.
import { AppError, type AlertPhoneCodeSent, type AlertPhones, type ConfirmAlertPhoneBody, type LocaleCodeValue } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import type { PoolClient } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import { assertPhoneCodeAllowed, codeSubject, nameInText, type StorePhoneDeps } from "../onboarding/index.ts";
import { decryptPii, encryptPii, phoneKey } from "../pii/index.ts";
import type { StoreDeps } from "../stores/index.ts";

export const MAX_ALERT_PHONES = 3;
export interface AlertPhoneDeps extends StoreDeps { readonly piiKey: Uint8Array; readonly tokenPepper: Uint8Array }
export interface AlertPhoneCodeDeps extends AlertPhoneDeps, Pick<StorePhoneDeps, "crypto" | "policy" | "phoneCodes"> {}

async function phonesOf(tx: PoolClient, storeId: string, lock: boolean): Promise<Buffer[]> {
  const { rows } = await tx.query<{ sealed: Buffer[] }>(`SELECT notify_sms_e164_enc AS sealed FROM stores WHERE id = $1${lock ? " FOR UPDATE" : ""}`, [storeId]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Store not found");
  return rows[0].sealed;
}

const view = (deps: AlertPhoneDeps, sealed: readonly Buffer[]): AlertPhones => ({
  phones: sealed.map((b) => { const n = decryptPii(deps.piiKey, b); return { id: phoneKey(deps.tokenPepper, n), last4: n.slice(-4) }; }),
});

async function change(deps: AlertPhoneDeps, actor: MerchantActor, storeId: string, next: (now: readonly Buffer[]) => Buffer[] | null): Promise<AlertPhones> {
  requireRole(actor, storeId, "MANAGER");
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const before = await phonesOf(tx, storeId, true);
    const after = next(before);
    if (after) await tx.query("UPDATE stores SET notify_sms_e164_enc = $2, version = version + 1 WHERE id = $1", [storeId, after]);
    return view(deps, after ?? before);
  });
}

export async function listAlertPhones(deps: AlertPhoneDeps, actor: MerchantActor, storeId: string): Promise<AlertPhones> {
  requireRole(actor, storeId, "MANAGER");
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => view(deps, await phonesOf(tx, storeId, false)));
}

function assertRoom(deps: AlertPhoneDeps, now: readonly Buffer[], e164: string): void {
  if (now.some((b) => decryptPii(deps.piiKey, b) === e164)) throw new AppError("VALIDATION_FAILED", "This number already gets the texts.", { reason: "ALREADY_ADDED" });
  if (now.length >= MAX_ALERT_PHONES) throw new AppError("VALIDATION_FAILED", "A store can have three alert numbers. Remove one first.", { fields: [{ path: "phone_e164", code: "too_many" }] });
}

/** Texts a code to the new number; nothing is added yet. Capped per number and per person, like the other phone codes. */
export async function sendAlertPhoneCode(deps: AlertPhoneCodeDeps, actor: MerchantActor, storeId: string, e164: string, locale: LocaleCodeValue): Promise<AlertPhoneCodeSent> {
  requireRole(actor, storeId, "MANAGER");
  const now = deps.clock.now();
  const challengeId = uuidv7(now.getTime());
  const { code, hash } = deps.crypto.issueOtp(codeSubject(challengeId, storeId));
  const expiresAt = new Date(now.getTime() + deps.policy.otpTtlMs);
  const store = await withActor(deps.pool, { ...merchantDbContext(actor), challengeId }, async (tx) => {
    assertRoom(deps, await phonesOf(tx, storeId, true), e164);
    const destination = deps.crypto.destinationHash(e164);
    await assertPhoneCodeAllowed(tx, { destination, userId: actor.userId, now });
    await tx.query(
      `INSERT INTO auth_challenges (id, channel, destination_hash, user_id, purpose, code_hash, expires_at, created_at)
       VALUES ($1, 'SMS', $2, $3, 'ALERT_PHONE', $4, $5, $6)`, [challengeId, destination, actor.userId, hash, expiresAt, now]);
    const { rows } = await tx.query<{ name: string }>("SELECT name FROM stores WHERE id = $1", [storeId]);
    return nameInText(rows[0]?.name ?? "DJL Order");
  });
  await deps.phoneCodes.sendStorePhoneCode({ to: e164, code, locale, challengeId, alertsFor: store }); // after commit
  return { challenge_id: challengeId, expires_at: expiresAt.toISOString() };
}

/** A wrong code is counted in a committed transaction before the error is raised, so retries cannot reset the counter. */
export async function confirmAlertPhone(deps: Omit<AlertPhoneCodeDeps, "phoneCodes">, actor: MerchantActor, storeId: string, input: ConfirmAlertPhoneBody): Promise<AlertPhones> {
  requireRole(actor, storeId, "MANAGER");
  const now = deps.clock.now();
  const result = await withActor(deps.pool, { ...merchantDbContext(actor), challengeId: input.challenge_id }, async (tx) => {
    const phones = await phonesOf(tx, storeId, true);
    const ch = (await tx.query<{ destination_hash: Buffer; code_hash: Buffer; attempts: number; expires_at: Date }>(
      `SELECT destination_hash, code_hash, attempts, expires_at FROM auth_challenges
       WHERE id = $1 AND purpose = 'ALERT_PHONE' AND user_id = $2 AND consumed_at IS NULL FOR UPDATE`, [input.challenge_id, actor.userId])).rows[0];
    const usable = ch && ch.expires_at > now && ch.attempts < deps.policy.otpMaxAttempts && deps.crypto.destinationHash(input.phone_e164).equals(ch.destination_hash);
    if (!usable) return "EXPIRED" as const;
    if (!deps.crypto.otpMatches(input.code, codeSubject(input.challenge_id, storeId), ch.code_hash)) {
      await tx.query("UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = $1", [input.challenge_id]);
      return "WRONG_CODE" as const;
    }
    assertRoom(deps, phones, input.phone_e164);
    await tx.query("UPDATE auth_challenges SET consumed_at = $2 WHERE id = $1", [input.challenge_id, now]);
    const after = [...phones, encryptPii(deps.piiKey, input.phone_e164)];
    await tx.query("UPDATE stores SET notify_sms_e164_enc = $2, version = version + 1 WHERE id = $1", [storeId, after]);
    return view(deps, after);
  });
  if (result === "EXPIRED") throw new AppError("OTP_INVALID", "This code has expired. Send a new one.", { reason: result });
  if (result === "WRONG_CODE") throw new AppError("OTP_INVALID", "That code is not right. Check the latest text and try again.", { reason: result });
  return result;
}

export async function removeAlertPhone(deps: AlertPhoneDeps, actor: MerchantActor, storeId: string, id: string): Promise<AlertPhones> {
  return change(deps, actor, storeId, (now) => {
    const left = now.filter((b) => phoneKey(deps.tokenPepper, decryptPii(deps.piiKey, b)) !== id);
    return left.length === now.length ? null : left;
  });
}
