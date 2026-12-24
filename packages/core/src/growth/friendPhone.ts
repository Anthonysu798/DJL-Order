// The invited friend confirms a mobile number by SMS (M11 §4.4, EC-256). One number earns once, ever, for whoever used it
// first. We keep the hash, not the number. The code goes out through the same challenge table, caps and sender as every other number.
import { AppError, type LocaleCodeValue } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import { assertPhoneCodeAllowed, codeSubject, type StorePhoneCodeSender } from "../onboarding/index.ts";
import type { AuthCrypto, IdentityPolicy } from "../identity/index.ts";
import { inSystemTx } from "../payments/index.ts";
import type { GrowthDeps } from "./growthDeps.ts";
import { cannotUse } from "./joinReferral.ts";
import { identityHash, refuseIfSeen, whoseIs } from "./identities.ts";

export type PhoneLineAnswer = "MOBILE" | "INTERNET" | "OTHER" | "UNKNOWN";
export interface FriendPhoneDeps extends GrowthDeps {
  readonly crypto: AuthCrypto; readonly policy: IdentityPolicy; readonly phoneCodes: StorePhoneCodeSender; readonly tokenPepper: Uint8Array;
  /** Never throws; UNKNOWN when it can't tell. */
  readonly lineOf: (e164: string) => Promise<PhoneLineAnswer>;
}

/** Canada and the United States only: that is where our customers and our text messages are. */
const NORTH_AMERICA = /^\+1[2-9]\d{2}[2-9]\d{6}$/;
const badNumber = (reason: string, message: string) => new AppError("VALIDATION_FAILED", message, { reason, fields: [{ path: "phone_e164", code: reason.toLowerCase() }] });

/** The deal this friend joined under decides about numbers we can't check. */
async function assertWaiting(tx: PoolClient, userId: string): Promise<"FLAG" | "REFUSE"> {
  const { rows } = await tx.query<{ confirmed: boolean; unknown_phone: "FLAG" | "REFUSE" }>(
    "SELECT u.phone_hash IS NOT NULL AS confirmed, t.unknown_phone FROM referrals r JOIN users u ON u.id = r.friend_id JOIN growth_terms t ON t.id = r.terms_id WHERE r.friend_id = $1 AND r.status = 'JOINED' AND u.status = 'ACTIVE'", [userId]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Invitation not found");
  if (rows[0].confirmed) throw new AppError("INVALID_TRANSITION", "Your mobile number is already confirmed.", { reason: "ALREADY_CONFIRMED" });
  return rows[0].unknown_phone;
}

export async function sendFriendPhoneCode(deps: FriendPhoneDeps, userId: string, e164: string, locale: LocaleCodeValue): Promise<{ challenge_id: string; expires_at: string }> {
  if (!NORTH_AMERICA.test(e164)) throw badNumber("INVALID_NUMBER", "Enter a mobile number from Canada or the United States.");
  const now = deps.clock.now();
  const challengeId = uuidv7(now.getTime());
  const { code, hash } = deps.crypto.issueOtp(codeSubject(challengeId, userId));
  const expiresAt = new Date(now.getTime() + deps.policy.otpTtlMs);
  const unknown = await inSystemTx(deps.pool, async (tx) => {
    const rule = await assertWaiting(tx, userId);
    const destination = deps.crypto.destinationHash(e164);
    await assertPhoneCodeAllowed(tx, { destination, userId, now }); // before the paid lookup
    await tx.query(
      `INSERT INTO auth_challenges (id, channel, destination_hash, user_id, purpose, code_hash, expires_at, created_at) VALUES ($1, 'SMS', $2, $3, 'FRIEND_PHONE', $4, $5, $6)`,
      [challengeId, destination, userId, hash, expiresAt, now]);
    return rule;
  });
  const line = await deps.lineOf(e164);
  if (line === "INTERNET") throw badNumber("INTERNET_NUMBER", "Internet phone numbers don't work here. Use your mobile number.");
  if (line !== "MOBILE" && unknown === "REFUSE") throw badNumber("NOT_CHECKED", "We couldn't check that this is a mobile number. Try another one.");
  if (line !== "MOBILE") {
    await deps.pool.query("UPDATE referrals SET flags = array_append(flags, 'PHONE_TYPE_UNKNOWN'), version = version + 1 WHERE friend_id = $1 AND status = 'JOINED' AND NOT ('PHONE_TYPE_UNKNOWN' = ANY (flags))", [userId]);
  }
  await deps.phoneCodes.sendStorePhoneCode({ to: e164, code, locale, challengeId }); // after commit
  return { challenge_id: challengeId, expires_at: expiresAt.toISOString() };
}

type Checked = "OK" | "EXPIRED" | "WRONG_CODE" | "SEEN";

/** A wrong code is counted in a committed transaction before the error is raised, so retries cannot reset the counter. */
export async function confirmFriendPhone(deps: Omit<FriendPhoneDeps, "phoneCodes" | "lineOf">, userId: string, input: { challenge_id: string; phone_e164: string; code: string }): Promise<void> {
  const now = deps.clock.now();
  const result = await inSystemTx<Checked>(deps.pool, async (tx) => {
    await assertWaiting(tx, userId);
    const ch = (await tx.query<{ destination_hash: Buffer; code_hash: Buffer; attempts: number; expires_at: Date }>(
      `SELECT destination_hash, code_hash, attempts, expires_at FROM auth_challenges WHERE id = $1 AND purpose = 'FRIEND_PHONE' AND user_id = $2 AND consumed_at IS NULL FOR UPDATE`,
      [input.challenge_id, userId])).rows[0];
    if (!ch || ch.expires_at <= now || ch.attempts >= deps.policy.otpMaxAttempts || !deps.crypto.destinationHash(input.phone_e164).equals(ch.destination_hash)) return "EXPIRED";
    if (!deps.crypto.otpMatches(input.code, codeSubject(input.challenge_id, userId), ch.code_hash)) {
      await tx.query("UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = $1", [input.challenge_id]);
      return "WRONG_CODE";
    }
    await tx.query("UPDATE auth_challenges SET consumed_at = $2 WHERE id = $1", [input.challenge_id, now]);
    const hash = identityHash(deps.tokenPepper, "PHONE", input.phone_e164);
    if (await refuseIfSeen(tx, userId, [await whoseIs(tx, "PHONE", hash, userId, now)], now)) return "SEEN";
    await tx.query("UPDATE users SET phone_hash = $2, version = version + 1 WHERE id = $1", [userId, hash]);
    return "OK";
  });
  if (result === "EXPIRED") throw new AppError("OTP_INVALID", "This code has expired. Send a new one.", { reason: result });
  if (result === "WRONG_CODE") throw new AppError("OTP_INVALID", "That code is not right. Check the latest text and try again.", { reason: result });
  if (result === "SEEN") throw cannotUse();
}
