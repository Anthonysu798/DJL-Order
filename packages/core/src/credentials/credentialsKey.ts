// The key that seals keys restaurants and providers gave us (CREDENTIALS_KEY_HEX, SEC-022): never the PII key. Deps carry
// 32 bytes, or 64 while it is being changed: the new key, then the one it replaces. The row notes which key sealed it.
import { createHash } from "node:crypto";

const HEX = /^[0-9a-f]{64}$/;

export function credentialsRing(currentHex: string, previousHex?: string): Uint8Array {
  if (!HEX.test(currentHex) || (previousHex !== undefined && !HEX.test(previousHex))) throw new Error("A credentials key is 64 hex characters");
  if (currentHex === previousHex) throw new Error("CREDENTIALS_KEY_PREVIOUS_HEX must be the old key, not the new one");
  return Buffer.from(currentHex + (previousHex ?? ""), "hex");
}

export function keysOf(ring: Uint8Array): readonly Uint8Array[] {
  if (ring.length !== 32 && ring.length !== 64) throw new Error("The credentials key must be 32 bytes, or 64 while it is being changed");
  return ring.length === 64 ? [ring.subarray(0, 32), ring.subarray(32)] : [ring];
}

/** A short name for a key (fits `key_version`), so rows still under the old key can be counted. Says nothing about the key. */
export function keyVersion(key: Uint8Array): number {
  return createHash("sha256").update("maple:credentials-key-id:v1").update(key).digest().readUInt16BE(0) & 0x7fff;
}
