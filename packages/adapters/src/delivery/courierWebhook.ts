// Shared webhook checks (AGENTS §5): constant-time comparison, a 5-minute age limit, and JSON read only after the
// sender is proven.
import { createHash, timingSafeEqual } from "node:crypto";
import type { CourierWebhookHeaders, CourierWebhookRefusal, CourierWebhookResult } from "./types.ts";

export const MAX_WEBHOOK_AGE_MS = 5 * 60_000;
const MAX_WEBHOOK_BYTES = 256 * 1024;

export const refuse = (reason: CourierWebhookRefusal): CourierWebhookResult => ({ ok: false, reason });

export function header(headers: CourierWebhookHeaders, name: string): string | null {
  for (const [key, value] of Object.entries(headers)) if (key.toLowerCase() === name && value) return value;
  return null;
}

/** Digests first, so neither the time nor an exception tells how long the secret is. */
export function sameSecret(a: string | Uint8Array, b: string | Uint8Array): boolean {
  const digest = (v: string | Uint8Array) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export const tooOld = (createdAt: Date, now: Date): boolean => Math.abs(now.getTime() - createdAt.getTime()) > MAX_WEBHOOK_AGE_MS;

export function readBody(rawBody: string | Uint8Array): unknown {
  if (rawBody.length > MAX_WEBHOOK_BYTES) return undefined;
  try {
    return JSON.parse(typeof rawBody === "string" ? rawBody : Buffer.from(rawBody).toString("utf8"));
  } catch {
    return undefined;
  }
}
