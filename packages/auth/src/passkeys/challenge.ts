// A challenge the server can recognise without having stored it: random | expiry | HMAC(purpose, random, expiry). Asking for
// one writes nothing, so it can't be used to fill the database. The caller records it once answered (single use).
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const PASSKEY_CHALLENGE_TTL_MS = 5 * 60_000;
const RANDOM = 24;
const EXPIRY = 8;
const MAC = 32;

const mac = (pepper: Uint8Array, binding: string, head: Buffer) =>
  createHmac("sha256", pepper).update("passkey-challenge\u0000").update(binding, "utf8").update("\u0000").update(head).digest();

export function issueChallenge(pepper: Uint8Array, binding: string, now: Date): Uint8Array<ArrayBuffer> {
  const expiry = Buffer.alloc(EXPIRY);
  expiry.writeBigUInt64BE(BigInt(now.getTime() + PASSKEY_CHALLENGE_TTL_MS));
  const head = Buffer.concat([randomBytes(RANDOM), expiry]);
  return new Uint8Array(Buffer.concat([head, mac(pepper, binding, head)]));
}

export function challengeIsOurs(pepper: Uint8Array, binding: string, challenge: string, now: Date): boolean {
  const raw = Buffer.from(challenge, "base64url");
  if (raw.length !== RANDOM + EXPIRY + MAC || raw.toString("base64url") !== challenge) return false;
  const head = raw.subarray(0, RANDOM + EXPIRY);
  if (!timingSafeEqual(raw.subarray(RANDOM + EXPIRY), mac(pepper, binding, head))) return false;
  return raw.readBigUInt64BE(RANDOM) > BigInt(now.getTime());
}
