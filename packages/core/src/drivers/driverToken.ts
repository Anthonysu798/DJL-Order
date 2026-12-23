// The secret in a driver's one-delivery link (05 §5, DLV-016). It is derived, not stored: HMAC over the delivery and
// this assignment, so the text can be (re)sent from the outbox without a secret at rest. The database keeps SHA-256 of
// it; reassigning writes a new hash, which kills the old link.
import { createHash, createHmac } from "node:crypto";

export const DRIVER_LINK_TTL_MS = 12 * 60 * 60_000;
/** After the delivery ends the page still shows the result for an hour. */
export const DRIVER_LINK_AFTER_MS = 60 * 60_000;

export function driverToken(pepper: Uint8Array, deliveryId: string, assignmentId: string): string {
  return createHmac("sha256", pepper).update(`maple:driver:v1|${deliveryId}|${assignmentId}`).digest("base64url");
}
export const driverTokenHash = (token: string): Buffer => createHash("sha256").update(token).digest();
export const isDriverToken = (token: string | undefined): token is string => token !== undefined && /^[A-Za-z0-9_-]{43}$/.test(token);
