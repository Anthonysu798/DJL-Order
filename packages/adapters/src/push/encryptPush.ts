// Message encryption for Web Push (RFC 8291 over RFC 8188 aes128gcm): only the browser can read it, not the push
// service. One record, no padding. https://www.rfc-editor.org/rfc/rfc8291 (fetched 2026-12-22)
import { createCipheriv, createECDH, createHmac, randomBytes } from "node:crypto";
import type { PushTarget } from "./types.ts";

const RECORD_SIZE = 4_096;
/** 4096 − header (86) − tag (16) − delimiter (1). */
export const PUSH_MAX_BYTES = 3_993;

const hmac = (key: Uint8Array, ...parts: readonly Uint8Array[]): Buffer => {
  const h = createHmac("sha256", key);
  for (const p of parts) h.update(p);
  return h.digest();
};
const info = (label: string) => Buffer.from(`Content-Encoding: ${label}\0`, "latin1");
const ONE = Buffer.from([1]);

/** `fixed` is only for the RFC's worked example; every real message gets its own key pair and salt. */
export function encryptPush(target: Pick<PushTarget, "p256dh" | "auth">, plain: Uint8Array, fixed?: { readonly privateKey: Uint8Array; readonly salt: Uint8Array }): Buffer {
  if (plain.length > PUSH_MAX_BYTES) throw new Error("push message too long");
  const theirs = Buffer.from(target.p256dh, "base64url");
  if (theirs.length !== 65 || theirs[0] !== 4 || target.auth.length !== 16) throw new Error("push keys are malformed");
  const ecdh = createECDH("prime256v1");
  if (fixed) ecdh.setPrivateKey(fixed.privateKey); else ecdh.generateKeys();
  const ours = ecdh.getPublicKey();
  const salt = fixed?.salt ?? randomBytes(16);
  const shared = ecdh.computeSecret(theirs); // throws for a point that is not on the curve
  const ikm = hmac(hmac(target.auth, shared), Buffer.from("WebPush: info\0", "latin1"), theirs, ours, ONE);
  const prk = hmac(salt, ikm);
  const key = hmac(prk, info("aes128gcm"), ONE).subarray(0, 16);
  const nonce = hmac(prk, info("nonce"), ONE).subarray(0, 12);
  const cipher = createCipheriv("aes-128-gcm", key, nonce);
  const body = Buffer.concat([cipher.update(plain), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(RECORD_SIZE);
  return Buffer.concat([salt, size, Buffer.from([ours.length]), ours, body]);
}
