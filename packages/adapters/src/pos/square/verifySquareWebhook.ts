// Square webhook verification (specs/02 §10.7, AGENTS §5). Signature = base64(HMAC-SHA256(signature key,
// notification URL + raw body)) in header x-square-hmacsha256-signature; compared in constant time.
// Construction confirmed in the official SDK helper (payload = notificationUrl + requestBody, base64 digest):
//   https://github.com/square/square-nodejs-sdk/blob/master/src/wrapper/WebhooksHelper.ts
//   https://developer.squareup.com/docs/webhooks/step3validate
// Freshness: AGENTS §5 rejects > 5 min skew, for first deliveries and retries alike. Square retries for up to 24 h with
// the original created_at (https://developer.squareup.com/docs/webhooks/overview), so late retries are dropped and the
// periodic catalog sync + order lookup reconcile instead. Allowing older retries is a BLOCKING decision (DECISIONS-LOG
// 2026-12-20 "Square webhook retry window") awaiting human approval.
import { createHmac, timingSafeEqual } from "node:crypto";
import { PosAdapterError } from "../posAdapterError.ts";
import type { PosWebhookEvent } from "../types.ts";

export const SQUARE_SIGNATURE_HEADER = "x-square-hmacsha256-signature";
export const SQUARE_RETRY_HEADER = "square-retry-number";
export const MAX_SKEW_MS = 5 * 60 * 1000;

export interface SquareWebhookSecrets {
  readonly signatureKey: string;
  /** Exactly the notification URL registered for the subscription (scheme, host, path, query). */
  readonly notificationUrl: string;
}

export function squareSignature(secrets: SquareWebhookSecrets, rawBody: Uint8Array): string {
  return createHmac("sha256", secrets.signatureKey).update(secrets.notificationUrl, "utf8").update(rawBody).digest("base64");
}

function badSignature(message: string): PosAdapterError {
  return new PosAdapterError("BAD_SIGNATURE", message);
}

function signatureMatches(secrets: SquareWebhookSecrets, rawBody: Uint8Array, header: string): boolean {
  const expected = Buffer.from(squareSignature(secrets, rawBody), "base64");
  const given = Buffer.from(header.trim(), "base64");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Square stamps every event. One without a time has no age we could trust, so it is refused like an old one (RT-040). */
function checkFreshness(createdAt: string | null, now: Date): void {
  if (createdAt === null) throw badSignature("Square webhook has no created_at");
  const at = Date.parse(createdAt);
  if (Number.isNaN(at)) throw badSignature("Square webhook created_at is not a timestamp");
  const age = now.getTime() - at;
  if (age > MAX_SKEW_MS || age < -MAX_SKEW_MS) throw badSignature("Square webhook is outside the allowed time window");
}

interface RawEvent { merchant_id?: unknown; location_id?: unknown; type?: unknown; event_id?: unknown; created_at?: unknown; data?: unknown }

const optionalString = (v: unknown): string | undefined => (typeof v === "string" && v.length > 0 ? v : undefined);

export function verifySquareWebhook(rawBody: Uint8Array, headers: Headers, secrets: SquareWebhookSecrets, now: Date): PosWebhookEvent {
  if (!secrets.signatureKey || !secrets.notificationUrl) throw badSignature("Square webhook secrets are not configured");
  const header = headers.get(SQUARE_SIGNATURE_HEADER);
  if (!header) throw badSignature("Missing Square signature header");
  if (!signatureMatches(secrets, rawBody, header)) throw badSignature("Square webhook signature mismatch");

  let parsed: RawEvent;
  try {
    parsed = JSON.parse(Buffer.from(rawBody).toString("utf8")) as RawEvent;
  } catch {
    throw new PosAdapterError("REJECTED", "Square webhook body is not JSON");
  }
  const eventId = optionalString(parsed.event_id);
  const type = optionalString(parsed.type);
  if (!eventId || !type) throw new PosAdapterError("REJECTED", "Square webhook lacks event_id or type");
  const createdAt = optionalString(parsed.created_at) ?? null;
  checkFreshness(createdAt, now);
  const merchantId = optionalString(parsed.merchant_id);
  const locationId = optionalString(parsed.location_id);
  return {
    eventId,
    type,
    ...(merchantId ? { merchantId } : {}),
    ...(locationId ? { locationId } : {}),
    createdAt,
    data: parsed.data ?? null,
  };
}
