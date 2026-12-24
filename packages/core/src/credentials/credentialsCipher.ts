// AES-256-GCM for provider keys. Layout: version(1) | iv(12) | tag(16) | ciphertext. Row id, store and provider are the
// associated data: a sealed value copied to another row or another restaurant doesn't open.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { keysOf } from "./credentialsKey.ts";

const LAYOUT = 1;
export interface CredentialsBinding { readonly id: string; readonly storeId: string; readonly provider: string }

const associated = (b: CredentialsBinding) => Buffer.from(`maple:credentials:v1:${b.id}:${b.storeId}:${b.provider}`, "utf8");

export function sealSecret(key: Uint8Array, to: CredentialsBinding, secret: Readonly<Record<string, string>>): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(associated(to));
  const body = Buffer.concat([cipher.update(JSON.stringify(secret), "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from([LAYOUT]), iv, cipher.getAuthTag(), body]);
}

function openWith(key: Uint8Array, to: CredentialsBinding, sealed: Buffer): string {
  const d = createDecipheriv("aes-256-gcm", key, sealed.subarray(1, 13), { authTagLength: 16 }).setAAD(associated(to));
  d.setAuthTag(sealed.subarray(13, 29));
  return Buffer.concat([d.update(sealed.subarray(29)), d.final()]).toString("utf8");
}

/** Throws one plain error for every reason (wrong key, altered, other row): it never carries any of the content. */
export function openSecret(ring: Uint8Array, to: CredentialsBinding, sealed: Buffer): Record<string, string> {
  if (sealed[0] === LAYOUT && sealed.length >= 29) {
    for (const key of keysOf(ring)) {
      try { return JSON.parse(openWith(key, to, sealed)) as Record<string, string>; } catch { /* the other key may open it */ }
    }
  }
  throw new Error("These credentials can't be opened");
}
