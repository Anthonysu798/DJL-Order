// TOTP (RFC 6238: SHA-1, 30 s, 6 digits — what every authenticator app supports). Pure functions; no storage.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const STEP_MS = 30_000;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** 160 random bits in base32 (RFC 4226 recommends 160). 20 bytes make exactly 32 characters, so no padding. */
export function newTotpSecret(): string {
  let bits = "";
  for (const b of randomBytes(20)) bits += b.toString(2).padStart(8, "0");
  return (bits.match(/.{5}/g) ?? []).map((c) => ALPHABET[Number.parseInt(c, 2)]).join("");
}

function base32Decode(secret: string): Buffer {
  const bits = [...secret].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => Number.parseInt(b, 2)));
}

export function totpAt(secret: string, step: bigint): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(step);
  const mac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = (mac[19] ?? 0) & 0xf;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** The matching time step, one step of clock drift either way, and only if newer than the last code used. */
export function matchTotpStep(secret: string, code: string, now: Date, lastStep: bigint): bigint | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = BigInt(Math.floor(now.getTime() / STEP_MS));
  let found: bigint | null = null;
  for (const step of [current - 1n, current, current + 1n]) {
    if (timingSafeEqual(Buffer.from(totpAt(secret, step)), Buffer.from(code)) && step > lastStep) found = step;
  }
  return found;
}

/** No account name in the URI: it ends up in QR codes and app screenshots. */
export const otpauthUri = (secret: string) => `otpauth://totp/DJL%20Order%20Admin?secret=${secret}&issuer=DJL%20Order&algorithm=SHA1&digits=6&period=30`;
