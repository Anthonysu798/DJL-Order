import { describe, expect, it } from "vitest";
import { EXTERNAL_ID, NOW } from "../courierFixtures.test-support.ts";
import { verifyDoorDashDriveWebhook } from "./doordashWebhook.ts";

const SECRET = "Basic bG9uZy1yYW5kb20tdmFsdWU=";
const payload = (over: Record<string, unknown> = {}) => JSON.stringify({
  created_at: "2027-01-15T16:59:30.791883Z", event_name: "DASHER_CONFIRMED", external_delivery_id: EXTERNAL_ID, pickup_external_business_id: "biz-1", dasher_name: "John D.", dropoff_phone_number: "+16505550100", ...over,
});
const verify = (raw: string, authorization: string | undefined = SECRET, secret = SECRET) => verifyDoorDashDriveWebhook(raw, { Authorization: authorization }, secret, NOW);

describe("DoorDash Drive webhook", () => {
  it("needs the exact header value set in the portal", () => {
    expect(verify(payload()).ok).toBe(true);
    for (const wrong of ["", "Basic x", `${SECRET} `, SECRET.toLowerCase()]) expect(verify(payload(), wrong)).toEqual({ ok: false, reason: "SIGNATURE" });
    expect(verify(payload(), "", "")).toEqual({ ok: false, reason: "SIGNATURE" });
    expect(verifyDoorDashDriveWebhook(payload(), {}, SECRET, NOW)).toEqual({ ok: false, reason: "SIGNATURE" });
  });

  it.each([
    ["DASHER_CONFIRMED", "ASSIGNED"], ["DASHER_CONFIRMED_PICKUP_ARRIVAL", "AT_PICKUP"], ["DASHER_PICKED_UP", "PICKED_UP"], ["DASHER_CONFIRMED_DROPOFF_ARRIVAL", "AT_DROPOFF"],
    ["DASHER_DROPPED_OFF", "DELIVERED"], ["DELIVERY_CANCELLED", "CANCELED"], ["DELIVERY_RETURN_INITIALIZED", "PICKED_UP"], ["DELIVERY_RETURNED", "RETURNED"],
  ])("%s → %s", (event_name, status) => {
    const result = verify(payload({ event_name }));
    expect(result).toMatchObject({ ok: true, event: { provider: "DOORDASH_DRIVE", externalId: EXTERNAL_ID, externalCustomerId: "biz-1", livemode: null, status } });
    expect(JSON.stringify(result)).not.toMatch(/John|6505550100/);
  });

  it("the same event has the same id, another event another", () => {
    const id = (raw: string) => { const r = verify(raw); return r.ok ? r.event.eventId : null; };
    expect(id(payload())).toBe(id(payload({ fee: 975 })));
    expect(id(payload())).not.toBe(id(payload({ event_name: "DASHER_PICKED_UP" })));
  });

  it("ignores positions and unknown events; refuses old and odd bodies", () => {
    for (const event_name of ["dasher_enroute_to_pickup", "DELIVERY_BATCHED", "toString"]) expect(verify(payload({ event_name }))).toEqual({ ok: false, reason: "IGNORED" });
    expect(verify(payload({ created_at: "2027-01-15T16:54:00Z" }))).toEqual({ ok: false, reason: "STALE" });
    for (const raw of ["nope", "[]", payload({ created_at: "yesterday" }), payload({ external_delivery_id: 5 })]) expect(verify(raw)).toEqual({ ok: false, reason: "MALFORMED" });
  });
});
