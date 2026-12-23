// Who is sending (RFC 8292): a short-lived ES256 token for one push service, signed with DJL Order's own key pair.
// https://www.rfc-editor.org/rfc/rfc8292 (fetched 2026-12-22)
import { createECDH, createPrivateKey, sign, type KeyObject } from "node:crypto";

export interface VapidConfig {
  /** 65 bytes, base64url. Also given to browsers, which accept messages from this key only. */
  readonly publicKey: string;
  /** 32 bytes, base64url. Secret. */
  readonly privateKey: string;
  /** mailto: or https: address a push service can reach us at. */
  readonly subject: string;
}
const VALID_FOR_S = 12 * 3_600; // the RFC allows 24 h at most; leave room for clocks that disagree
const b64 = (v: string | Uint8Array) => Buffer.from(v).toString("base64url");

export function vapidKey(config: VapidConfig): KeyObject {
  const secret = Buffer.from(config.privateKey, "base64url");
  const pub = Buffer.from(config.publicKey, "base64url");
  if (secret.length !== 32 || pub.length !== 65) throw new Error("VAPID keys are malformed");
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(secret);
  if (!ecdh.getPublicKey().equals(pub)) throw new Error("VAPID_PUBLIC_KEY does not belong to VAPID_PRIVATE_KEY");
  return createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", d: b64(secret), x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)) } });
}

export function vapidHeader(config: VapidConfig, key: KeyObject, endpoint: string, now: Date): string {
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now.getTime() / 1_000) + VALID_FOR_S, sub: config.subject };
  const body = `${b64(JSON.stringify({ typ: "JWT", alg: "ES256" }))}.${b64(JSON.stringify(claims))}`;
  const signature = sign("sha256", Buffer.from(body), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${body}.${b64(signature)}, k=${config.publicKey}`;
}
