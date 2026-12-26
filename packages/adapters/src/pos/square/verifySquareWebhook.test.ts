// Webhook signature + freshness (02 §10.7, AGENTS §5 "verify signatures … reject > 5 min skew").
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MAX_SKEW_MS, SQUARE_RETRY_HEADER, SQUARE_SIGNATURE_HEADER, squareSignature, verifySquareWebhook } from "./verifySquareWebhook.ts";

const secrets = { signatureKey: "test-signature-key", notificationUrl: "https://api.maple.test/v1/webhooks/pos/square" };
const NOW = new Date("2026-12-21T18:00:00Z");
const event = (createdAt: string) => ({ merchant_id: "SYNTH_MERCHANT", location_id: "SYNTH_LOC_MAIN", type: "order.updated", event_id: "evt-1", created_at: createdAt, data: { type: "order", id: "SQ_ORDER_1", object: {} } });
const body = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const signed = (raw: Uint8Array, extra: Record<string, string> = {}) => new Headers({ ...extra, [SQUARE_SIGNATURE_HEADER]: squareSignature(secrets, raw) });

describe("verifySquareWebhook", () => {
  it("matches the documented construction: base64 HMAC-SHA256 of notification URL + raw body", () => {
    const raw = body(event("2026-12-21T17:59:00Z"));
    const expected = createHmac("sha256", secrets.signatureKey).update(secrets.notificationUrl + Buffer.from(raw).toString("utf8")).digest("base64");
    expect(squareSignature(secrets, raw)).toBe(expected);
  });

  it("accepts a valid signature and returns the event", () => {
    const raw = body(event("2026-12-21T17:59:00Z"));
    expect(verifySquareWebhook(raw, signed(raw), secrets, NOW)).toEqual({
      eventId: "evt-1", type: "order.updated", merchantId: "SYNTH_MERCHANT", locationId: "SYNTH_LOC_MAIN", createdAt: "2026-12-21T17:59:00Z",
      data: { type: "order", id: "SQ_ORDER_1", object: {} },
    });
  });

  it("RT-040: rejects a signed event without a time, or with one that is no time", () => {
    for (const created_at of [undefined, 1_750_000_000, "soon"]) {
      const raw = body({ ...event("x"), created_at });
      expect(() => verifySquareWebhook(raw, signed(raw), secrets, NOW)).toThrow(expect.objectContaining({ kind: "BAD_SIGNATURE" }));
    }
  });

  it("rejects a tampered body, a wrong URL, a missing header and a garbage header", () => {
    const raw = body(event("2026-12-21T17:59:00Z"));
    const headers = signed(raw);
    expect(() => verifySquareWebhook(body({ ...event("2026-12-21T17:59:00Z"), type: "x" }), headers, secrets, NOW)).toThrow(expect.objectContaining({ kind: "BAD_SIGNATURE" }));
    expect(() => verifySquareWebhook(raw, headers, { ...secrets, notificationUrl: "https://other.test/hook" }, NOW)).toThrow(expect.objectContaining({ kind: "BAD_SIGNATURE" }));
    expect(() => verifySquareWebhook(raw, new Headers(), secrets, NOW)).toThrow(expect.objectContaining({ kind: "BAD_SIGNATURE" }));
    expect(() => verifySquareWebhook(raw, new Headers({ [SQUARE_SIGNATURE_HEADER]: "abc" }), secrets, NOW)).toThrow(expect.objectContaining({ kind: "BAD_SIGNATURE" }));
  });

  it("rejects a first delivery more than 5 minutes old or in the future", () => {
    const stale = body(event(new Date(NOW.getTime() - MAX_SKEW_MS - 1000).toISOString()));
    expect(() => verifySquareWebhook(stale, signed(stale), secrets, NOW)).toThrow(expect.objectContaining({ kind: "BAD_SIGNATURE" }));
    const future = body(event(new Date(NOW.getTime() + MAX_SKEW_MS + 1000).toISOString()));
    expect(() => verifySquareWebhook(future, signed(future), secrets, NOW)).toThrow(expect.objectContaining({ kind: "BAD_SIGNATURE" }));
  });

  it("AGENTS §5: a Square retry older than 5 min is rejected like any other late delivery", () => {
    const hourOld = body(event("2026-12-21T17:00:00Z"));
    expect(() => verifySquareWebhook(hourOld, signed(hourOld, { [SQUARE_RETRY_HEADER]: "3" }), secrets, NOW)).toThrow(expect.objectContaining({ kind: "BAD_SIGNATURE" }));
    const dayOld = body(event("2026-12-20T17:00:00Z"));
    expect(() => verifySquareWebhook(dayOld, signed(dayOld, { [SQUARE_RETRY_HEADER]: "11" }), secrets, NOW)).toThrow(expect.objectContaining({ kind: "BAD_SIGNATURE" }));
  });

  it("fails closed when secrets are not configured, and rejects signed bodies without event_id", () => {
    const raw = body(event("2026-12-21T17:59:00Z"));
    expect(() => verifySquareWebhook(raw, signed(raw), { ...secrets, signatureKey: "" }, NOW)).toThrow(expect.objectContaining({ kind: "BAD_SIGNATURE" }));
    const noId = body({ type: "order.updated" });
    expect(() => verifySquareWebhook(noId, signed(noId), secrets, NOW)).toThrow(expect.objectContaining({ kind: "REJECTED" }));
  });
});
