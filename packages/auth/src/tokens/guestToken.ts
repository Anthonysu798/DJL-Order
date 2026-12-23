// Guest cart tokens (specs/06 §4, AGENTS §5): 256-bit random, shown once to the agent, stored only as an HMAC.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

function assertPepper(pepper: Uint8Array): void {
  if (pepper.length < 32) throw new Error("guest token pepper must be at least 32 bytes");
}

export function hashGuestToken(token: string, pepper: Uint8Array): Buffer {
  assertPepper(pepper);
  return createHmac("sha256", pepper).update(token, "utf8").digest();
}

export function issueGuestToken(pepper: Uint8Array): { token: string; hash: Buffer } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashGuestToken(token, pepper) };
}

/** Constant-time check of a presented token against the stored HMAC. Malformed input is simply false. */
export function guestTokenMatches(presented: string, storedHash: Uint8Array, pepper: Uint8Array): boolean {
  if (!TOKEN_SHAPE.test(presented)) return false;
  const actual = hashGuestToken(presented, pepper);
  return actual.length === storedHash.length && timingSafeEqual(actual, storedHash);
}

export function isGuestTokenShape(value: string): boolean {
  return TOKEN_SHAPE.test(value);
}
