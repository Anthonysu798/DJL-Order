// Stripe-compatible webhook signing for the mock: header `t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`,
// unknown entries ignored, any matching v1 accepted, compared in constant time, ±300 s tolerance against an injected
// clock (AGENTS §5 rejects > 5 min skew in either direction). Same scheme as Stripe's constructEvent /
// parseEventNotification: https://docs.stripe.com/webhooks/signature.md (fetched 2026-12-20).
// Pattern follows pos/square/verifySquareWebhook.ts.
import { createHmac, timingSafeEqual } from "node:crypto";
import { PaymentsProviderError } from "../types.ts";

export const MOCK_SIGNATURE_TOLERANCE_SECONDS = 300;

export interface SignedPayload {
  readonly rawBody: string;
  readonly signatureHeader: string;
}

export function mockSignature(secret: string, timestamp: number, rawBody: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
}

export function signMockPayload(secret: string, rawBody: string, now: Date): SignedPayload {
  const t = Math.floor(now.getTime() / 1000);
  return { rawBody, signatureHeader: `t=${t},v1=${mockSignature(secret, t, rawBody)}` };
}

function bad(message: string): PaymentsProviderError {
  return new PaymentsProviderError("SIGNATURE", `Mock webhook: ${message}`);
}

function parseHeader(header: string): { timestamp: number; signatures: string[] } {
  let timestamp = Number.NaN;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t" && /^\d{1,12}$/.test(value)) timestamp = Number(value);
    if (key === "v1" && /^[0-9a-f]{64}$/.test(value)) signatures.push(value);
  }
  return { timestamp, signatures };
}

/** Throws PaymentsProviderError("SIGNATURE") unless `header` signs `rawBody` with `secret` within the tolerance. */
export function verifyMockSignature(secret: string, rawBody: string, header: string, now: Date): void {
  if (!secret) throw bad("signing secret is not configured");
  const { timestamp, signatures } = parseHeader(header);
  if (Number.isNaN(timestamp) || signatures.length === 0) throw bad("signature header is malformed");
  const expected = Buffer.from(mockSignature(secret, timestamp, rawBody), "hex");
  const matches = signatures.some((sig) => {
    const given = Buffer.from(sig, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  if (!matches) throw bad("no signature matches the payload");
  const age = Math.floor(now.getTime() / 1000) - timestamp;
  if (age > MOCK_SIGNATURE_TOLERANCE_SECONDS || age < -MOCK_SIGNATURE_TOLERANCE_SECONDS) throw bad("timestamp is outside the tolerance");
}
