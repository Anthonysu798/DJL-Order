// Web sessions and sign-in codes (specs/10 SEC-013/SEC-014). Cookie = 256-bit random token; DB keeps its HMAC only.
// OTP = 6 digits from crypto.randomInt, HMAC'd with the challenge id so a code is useless for any other challenge.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;
const CODE_SHAPE = /^\d{6}$/;
const HOUR_MS = 3_600_000;

export type SessionKind = "CUSTOMER" | "MERCHANT" | "ADMIN" | "DEVICE";

/** Sliding lifetimes (SEC-013); device sessions are 30-day rolling (08 §7a). */
export const SESSION_TTL_MS: Readonly<Record<SessionKind, number>> = {
  CUSTOMER: 30 * 24 * HOUR_MS, MERCHANT: 12 * HOUR_MS, ADMIN: 8 * HOUR_MS, DEVICE: 30 * 24 * HOUR_MS,
};
/** Money, agreement and POS actions need an OTP within this window (08 §2: 15 min). */
export const RECENT_AUTH_MS = 15 * 60_000;
export const OTP_TTL_MS = 10 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
/** Per destination, per hour (specs/14 abuse limits on sign-in). */
export const OTP_MAX_PER_HOUR = 5;
export const SESSION_COOKIE = "maple_session";

function assertPepper(pepper: Uint8Array): void {
  if (pepper.length < 32) throw new Error("auth pepper must be at least 32 bytes");
}

function hmac(pepper: Uint8Array, ...parts: string[]): Buffer {
  assertPepper(pepper);
  const h = createHmac("sha256", pepper);
  for (const p of parts) h.update(p, "utf8").update("\u0000");
  return h.digest();
}

export function issueSessionToken(pepper: Uint8Array): { token: string; hash: Buffer } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hmac(pepper, "session", token) };
}

/** Null for anything that is not a well-formed token (the lookup is skipped entirely). */
export function hashSessionToken(token: string | undefined, pepper: Uint8Array): Buffer | null {
  if (!token || !TOKEN_SHAPE.test(token)) return null;
  return hmac(pepper, "session", token);
}

export function normalizeEmail(email: string): string | null {
  const e = email.trim().toLowerCase();
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/.test(e) ? e : null;
}

export function destinationHash(normalized: string, pepper: Uint8Array): Buffer {
  return hmac(pepper, "destination", normalized);
}

export function issueOtp(challengeId: string, pepper: Uint8Array): { code: string; hash: Buffer } {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return { code, hash: hmac(pepper, "otp", challengeId, code) };
}

export function otpMatches(presented: string, challengeId: string, storedHash: Uint8Array, pepper: Uint8Array): boolean {
  if (!CODE_SHAPE.test(presented)) return false;
  const actual = hmac(pepper, "otp", challengeId, presented);
  return actual.length === storedHash.length && timingSafeEqual(actual, storedHash);
}
