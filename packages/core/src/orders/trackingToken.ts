// Order tracking links (07 UX-007, W3.4). A guest has no account, so the tracking link carries an order-scoped
// capability in the URL fragment: `/o/{order}#t={token}`. The token is the order's cart id plus an HMAC over both
// ids with the server pepper (domain-separated), so it is unguessable, needs no table, and only ever opens the one
// order made from that cart — through the same guest-cart RLS path as the checkout page. Never logged.
import { createHmac, timingSafeEqual } from "node:crypto";
import { UUID_RE } from "../cart/index.ts";

const LABEL = "maple:order-tracking:v1";

function mac(pepper: Uint8Array, orderId: string, cartId: string): Buffer {
  return createHmac("sha256", pepper).update(`${LABEL}|${orderId.toLowerCase()}|${cartId.toLowerCase()}`).digest();
}

export function trackingToken(pepper: Uint8Array, orderId: string, cartId: string): string {
  return `${cartId.toLowerCase().replaceAll("-", "")}.${mac(pepper, orderId, cartId).toString("base64url")}`;
}

/** The cart id the token grants, or null when it is not a token for this order. Constant-time on the MAC. */
export function readTrackingToken(pepper: Uint8Array, orderId: string, token: string): string | null {
  const m = /^([0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m?.[1] || !m[2] || !UUID_RE.test(orderId)) return null;
  const hex = m[1];
  const cartId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const given = Buffer.from(m[2], "base64url");
  const expected = mac(pepper, orderId, cartId);
  return given.length === expected.length && timingSafeEqual(given, expected) ? cartId : null;
}
