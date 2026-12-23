// CHK-007: guest contact details are stored encrypted (AES-256-GCM). Layout: version(1) | iv(12) | tag(16) | ciphertext.
// The key comes from the secret manager via deps. While it is being changed (SEC-022, runbook leaked-key) deps carry 64
// bytes: the new key, then the old one. Everything is written with the first; what the first can't open, the second may.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = 1;

function keysOf(ring: Uint8Array): { readonly current: Uint8Array; readonly previous: Uint8Array | null } {
  if (ring.length !== 32 && ring.length !== 64) throw new Error("PII key must be 32 bytes, or 64 while it is being changed");
  return { current: ring.subarray(0, 32), previous: ring.length === 64 ? ring.subarray(32) : null };
}

export function encryptBytes(ring: Uint8Array, plain: Uint8Array): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keysOf(ring).current, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), body]);
}

function open(key: Uint8Array, buf: Buffer): Buffer {
  const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(1, 13), { authTagLength: 16 });
  decipher.setAuthTag(buf.subarray(13, 29));
  return Buffer.concat([decipher.update(buf.subarray(29)), decipher.final()]);
}

export function decryptBytes(ring: Uint8Array, sealed: Uint8Array): Buffer {
  const { current, previous } = keysOf(ring);
  const buf = Buffer.from(sealed);
  if (buf[0] !== VERSION || buf.length < 29) throw new Error("Unknown PII envelope");
  try { return open(current, buf); } catch (error) {
    if (!previous) throw error;
    return open(previous, buf);
  }
}

/** Whether the key in use opens it, so there is nothing left to do for it. */
export function isCurrent(ring: Uint8Array, sealed: Uint8Array): boolean {
  try { open(keysOf(ring).current, Buffer.from(sealed)); return true; } catch { return false; }
}

export const encryptPii = (ring: Uint8Array, plaintext: string): Buffer => encryptBytes(ring, Buffer.from(plaintext, "utf8"));
export const decryptPii = (ring: Uint8Array, sealed: Uint8Array): string => decryptBytes(ring, sealed).toString("utf8");

/** "pat@example.com" → "p••@example.com": enough for the customer to recognise, useless to anyone else. */
