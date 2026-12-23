// Store phone check (08 §3 step 3, LIVE checklist #4). The code goes to the number saved on the store — never to one in
// the request — and counts only while the store still has that number (0024 clears the flag when it changes).
// A STORE_PHONE challenge can never open a session (verifySignIn refuses it). Codes are capped per number and per person.
import { AppError, type OnboardingStatus, type PhoneCodeCheck, type PhoneCodeRequest, type PhoneCodeSent } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import type { PoolClient } from "pg";
import { requireRole, type MerchantActor } from "../access/index.ts";
import type { AuthCrypto, IdentityPolicy } from "../identity/index.ts";
import { assertPhoneCodeAllowed, codeSubject } from "./phoneCodeLimits.ts";
import { ownerDbContext, requireMerchantOwner } from "./ownerScope.ts";
import type { OnboardingDeps } from "./ports.ts";
import { readOnboardingStatus } from "./readStatus.ts";

/** Texts the code. Never logs the number or the code. */
export interface StorePhoneCodeSender {
  /** `alertsFor`: the store whose alert texts this number is about to get; the text says so. */
  sendStorePhoneCode(m: { to: string; code: string; locale: string; challengeId: string; alertsFor?: string }): Promise<void>;
}
export interface StorePhoneDeps extends Pick<OnboardingDeps, "pool" | "clock"> {
  readonly crypto: AuthCrypto;
  readonly policy: IdentityPolicy;
  readonly phoneCodes: StorePhoneCodeSender;
}

async function storePhone(tx: PoolClient, storeId: string, userId: string): Promise<{ phone: string; verified: boolean }> {
  const { rows } = await tx.query<{ merchant_id: string; phone_e164: string; phone_verified_at: Date | null }>(
    "SELECT merchant_id, phone_e164, phone_verified_at FROM stores WHERE id = $1 AND status <> 'RETIRED' FOR UPDATE", [storeId]);
  const s = rows[0];
  if (!s) throw new AppError("NOT_FOUND", "Store not found");
  await requireMerchantOwner(tx, s.merchant_id, userId);
  return { phone: s.phone_e164, verified: s.phone_verified_at !== null };
}

export async function sendStorePhoneCode(deps: StorePhoneDeps, actor: MerchantActor, input: PhoneCodeRequest): Promise<PhoneCodeSent> {
  requireRole(actor, input.store_id, "OWNER");
  const now = deps.clock.now();
  const challengeId = uuidv7(now.getTime());
  const { code, hash } = deps.crypto.issueOtp(codeSubject(challengeId, input.store_id));
  const expiresAt = new Date(now.getTime() + deps.policy.otpTtlMs);
  const phone = await withActor(deps.pool, { ...ownerDbContext(actor), challengeId }, async (tx) => {
    const s = await storePhone(tx, input.store_id, actor.userId);
    if (s.verified) throw new AppError("INVALID_TRANSITION", "This number is already verified.");
    const destination = deps.crypto.destinationHash(s.phone);
    await assertPhoneCodeAllowed(tx, { destination, userId: actor.userId, now });
    await tx.query(
      `INSERT INTO auth_challenges (id, channel, destination_hash, user_id, purpose, code_hash, expires_at, created_at)
       VALUES ($1, 'SMS', $2, $3, 'STORE_PHONE', $4, $5, $6)`, [challengeId, destination, actor.userId, hash, expiresAt, now]);
    return s.phone;
  });
  await deps.phoneCodes.sendStorePhoneCode({ to: phone, code, locale: input.locale ?? "en-CA", challengeId }); // after commit
  return { challenge_id: challengeId, expires_at: expiresAt.toISOString(), phone_last4: phone.slice(-4) };
}

/** A wrong code is counted in a committed transaction before the error is raised, so retries cannot reset the counter. */
export async function checkStorePhoneCode(deps: Omit<StorePhoneDeps, "phoneCodes">, actor: MerchantActor, input: PhoneCodeCheck): Promise<OnboardingStatus> {
  requireRole(actor, input.store_id, "OWNER");
  const now = deps.clock.now();
  const status = await withActor(deps.pool, { ...ownerDbContext(actor), challengeId: input.challenge_id }, async (tx) => {
    const s = await storePhone(tx, input.store_id, actor.userId);
    const { rows } = await tx.query<{ destination_hash: Buffer; code_hash: Buffer; attempts: number; expires_at: Date }>(
      `SELECT destination_hash, code_hash, attempts, expires_at FROM auth_challenges
       WHERE id = $1 AND purpose = 'STORE_PHONE' AND user_id = $2 AND consumed_at IS NULL FOR UPDATE`, [input.challenge_id, actor.userId]);
    const ch = rows[0];
    const usable = ch && ch.expires_at > now && ch.attempts < deps.policy.otpMaxAttempts && deps.crypto.destinationHash(s.phone).equals(ch.destination_hash);
    if (!usable) return "EXPIRED" as const;
    if (!deps.crypto.otpMatches(input.code, codeSubject(input.challenge_id, input.store_id), ch.code_hash)) {
      await tx.query("UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = $1", [input.challenge_id]);
      return "WRONG_CODE" as const;
    }
    await tx.query("UPDATE auth_challenges SET consumed_at = $2 WHERE id = $1", [input.challenge_id, now]);
    await tx.query("UPDATE stores SET phone_verified_at = $2, version = version + 1 WHERE id = $1", [input.store_id, now]);
    return readOnboardingStatus(tx, actor.userId, { storeId: input.store_id }, now);
  });
  if (status === "EXPIRED") throw new AppError("OTP_INVALID", "This code has expired. Request a new one.", { reason: status });
  if (status === "WRONG_CODE") throw new AppError("OTP_INVALID", "That code is not right. Check the latest text and try again.", { reason: status });
  return status;
}
