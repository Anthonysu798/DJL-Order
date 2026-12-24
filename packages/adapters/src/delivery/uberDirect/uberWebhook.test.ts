import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CUSTOMER_PHONE, EXTERNAL_ID, NOW } from "../courierFixtures.test-support.ts";
import { verifyUberDirectWebhook } from "./uberWebhook.ts";

const SECRET = "signing-key-1";
const sign = (raw: string | Uint8Array, secret = SECRET) => createHmac("sha256", secret).update(raw).digest("hex");
const payload = (over: Record<string, unknown> = {}) => JSON.stringify({
  id: "evt_1", kind: "event.delivery_status", status: "pickup", created: "2027-01-15T16:59:30.000Z", delivery_id: "del_abc-1", customer_id: "cus_1", live_mode: true,
  data: { id: "del_abc-1", external_id: EXTERNAL_ID, courier_imminent: true, dropoff: { name: "Maria L.", phone_number: CUSTOMER_PHONE }, note: "caf\u00e9 \\u0026" }, ...over,
});
const verify = (raw: string | Uint8Array, headers: Record<string, string> = { "X-Uber-Signature": sign(raw) }, now = NOW) => verifyUberDirectWebhook(raw, headers, SECRET, now);

describe("Uber Direct webhook", () => {
  it("accepts either signature header over the raw body and keeps ids only", () => {
    const raw = payload();
    const expected = { ok: true, event: {
      provider: "UBER_DIRECT", eventId: "evt_1", externalId: EXTERNAL_ID, providerDeliveryId: "del_abc-1", externalCustomerId: "cus_1", livemode: true, status: "AT_PICKUP", occurredAt: new Date("2027-01-15T16:59:30Z"),
    } };
    expect(verify(raw)).toEqual(expected);
    expect(verify(new TextEncoder().encode(raw), { "x-postmates-signature": sign(raw) })).toEqual(expected);
  });

  it("refuses a missing, wrong or re-used signature and an empty secret", () => {
    const raw = payload();
    for (const headers of [{}, { "x-uber-signature": "" }, { "x-uber-signature": "zz" }, { "x-uber-signature": sign(raw, "other") }, { "x-uber-signature": sign(payload({ status: "delivered" })) }]) {
      expect(verify(raw, headers as Record<string, string>)).toEqual({ ok: false, reason: "SIGNATURE" });
    }
    expect(verifyUberDirectWebhook(raw, { "x-uber-signature": sign(raw, "") }, "", NOW)).toEqual({ ok: false, reason: "SIGNATURE" });
  });

  it("refuses events more than 5 minutes old or from the future", () => {
    const at = (min: number) => new Date(Date.parse("2027-01-15T16:59:30Z") + min * 60_000);
    expect(verify(payload(), undefined, at(5)).ok).toBe(true);
    expect(verify(payload(), undefined, at(5.1))).toEqual({ ok: false, reason: "STALE" });
    expect(verify(payload(), undefined, at(-5.1))).toEqual({ ok: false, reason: "STALE" });
  });

  it("the trip back to the restaurant never looks like a delivery; other kinds are ignored; odd bodies refused", () => {
    expect(verify(payload({ delivery_id: "ret_1", status: "delivered" }))).toEqual({ ok: false, reason: "IGNORED" });
    expect(verify(JSON.stringify({ kind: "event.courier_update", location: { lat: 1, lng: 2 } }))).toEqual({ ok: false, reason: "IGNORED" });
    for (const raw of ["nope", "{}", payload({ status: "teleported" }), payload({ created: undefined }), payload({ delivery_id: 5 })]) expect(verify(raw)).toEqual({ ok: false, reason: "MALFORMED" });
  });
});
