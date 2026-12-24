// DoorDash Drive against a scripted provider. Answers follow https://developer.doordash.com/en-US/api/drive/
import { createHmac } from "node:crypto";
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { createRequest, CUSTOMER_STREET, EXTERNAL_ID, failure, fakeProvider, json, NOW, quoteRequest } from "../courierFixtures.test-support.ts";
import type { DoorDashDriveAccountRef } from "../types.ts";
import { doorDashDriveFactory } from "./DoorDashDriveAdapter.ts";

const SECRET = Buffer.from("a signing secret with bytes \xff\xfe", "latin1");
const account: DoorDashDriveAccountRef = {
  provider: "DOORDASH_DRIVE", externalCustomerId: "biz-1", externalStoreId: "store-1", livemode: true,
  credentials: { developerId: "dev-1", keyId: "key-1", signingSecret: SECRET.toString("base64url") },
};
const delivery = (over: Record<string, unknown> = {}) => ({
  external_delivery_id: EXTERNAL_ID, delivery_status: "created", currency: "CAD", fee: 975, tax: 127, tip: 300, support_reference: "1343593362", dropoff_address: CUSTOMER_STREET,
  tracking_url: "https://doordash.com/drive/portal/track/5390", pickup_time_estimated: "2027-01-15T17:20:00.123456Z", dropoff_time_estimated: "2027-01-15T17:45:00Z", ...over,
});
const error = (code: string) => ({ code, message: `secret text about ${CUSTOMER_STREET}` });

function setup(answer: Parameters<typeof fakeProvider>[0], over: Partial<DoorDashDriveAccountRef> = {}) {
  const { fetch, sent } = fakeProvider(answer);
  return { adapter: doorDashDriveFactory({ fetch, now: () => NOW, timeoutMs: 50 })({ ...account, ...over }), sent };
}

describe("DoorDash Drive sign-in", () => {
  it("signs a five-minute HS256 token with the decoded secret", async () => {
    const { adapter, sent } = setup(() => json(200, delivery()));
    await adapter.get(EXTERNAL_ID);
    const [head = "", payload = "", signature] = (sent[0]?.headers.get("authorization") ?? "").replace("Bearer ", "").split(".");
    const read = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString()) as Record<string, unknown>;
    expect(read(head)).toEqual({ alg: "HS256", typ: "JWT", "dd-ver": "DD-JWT-V1" });
    const iat = NOW.getTime() / 1000 - 10;
    expect(read(payload)).toEqual({ aud: "doordash", iss: "dev-1", kid: "key-1", iat, exp: iat + 300 });
    expect(signature).toBe(createHmac("sha256", SECRET).update(`${head}.${payload}`).digest("base64url"));
  });
});

describe("DoorDash Drive quote", () => {
  it("prices under an id no order will ever use, good for 5 minutes", async () => {
    const { adapter, sent } = setup((s) => json(200, delivery({ external_delivery_id: s.json["external_delivery_id"], delivery_status: "quote" })));
    const q = await adapter.quote(quoteRequest);
    expect(q).toMatchObject({ feeCents: 975, pickupEta: new Date("2027-01-15T17:20:00.123Z"), expiresAt: new Date("2027-01-15T17:05:00Z") });
    expect(q.externalQuoteId).toMatch(/^mplq-[0-9a-f-]{36}$/);
    expect(sent[0]?.url.href).toBe("https://openapi.doordash.com/drive/v2/quotes");
    expect(sent[0]?.json).toMatchObject({ dropoff_address: "77 Example Ave, Unit 5, Toronto, ON M5S 1A1, Canada", pickup_external_business_id: "biz-1", pickup_external_store_id: "store-1", order_value: 2500 });
  });

  it("outside the area → REJECTED; US dollars → REJECTED; server error → TRANSIENT", async () => {
    expect((await failure(setup(() => json(422, error("distance_too_long"))).adapter.quote(quoteRequest))).kind).toBe("REJECTED");
    expect((await failure(setup(() => json(200, delivery({ currency: "USD" }))).adapter.quote(quoteRequest))).kind).toBe("REJECTED");
    expect((await failure(setup(() => json(500, error("internal"))).adapter.quote(quoteRequest))).kind).toBe("TRANSIENT");
  });
});

describe("DoorDash Drive create (05 §4.2, EC-261)", () => {
  it("creates directly under our id; a quote id is never accepted", async () => {
    const { adapter, sent } = setup(() => json(200, delivery()), { externalStoreId: null });
    expect(await adapter.create({ ...createRequest, quoteId: "mplq-1" })).toMatchObject({ externalId: EXTERNAL_ID, providerDeliveryId: "1343593362", status: "REQUESTED", costCents: 975 });
    expect(sent.map((s) => `${s.method} ${s.url.pathname}`)).toEqual(["POST /drive/v2/deliveries"]);
    expect(sent[0]?.json).toMatchObject({
      external_delivery_id: EXTERNAL_ID, dropoff_contact_given_name: "Maria", dropoff_contact_family_name: "L.", dropoff_contact_send_notifications: false,
      contactless_dropoff: false, action_if_undeliverable: "dispose", tip: 300, pickup_reference_tag: "A7K2", pickup_time: "2027-01-15T17:20:00.000Z",
    });
    expect(sent[0]?.json).not.toHaveProperty("pickup_external_business_id");
  });

  it.each([
    ["timeout", "TIMEOUT" as const, "UNKNOWN_OUTCOME"], ["network error", "NETWORK" as const, "UNKNOWN_OUTCOME"], ["500", json(500, error("internal")), "UNKNOWN_OUTCOME"],
    ["success we cannot read", json(200, {}), "UNKNOWN_OUTCOME"], ["only a quote came back", json(200, delivery({ delivery_status: "quote" })), "UNKNOWN_OUTCOME"],
    ["another id came back", json(200, delivery({ external_delivery_id: "x" })), "UNKNOWN_OUTCOME"], ["validation error", json(400, error("validation_error")), "REJECTED"],
    ["not allowed", json(422, error("not_allowed")), "REJECTED"], ["429", json(429, error("rate_limited")), "TRANSIENT"],
  ])("%s → one request, %s", async (_name, answer, kind) => {
    const { adapter, sent } = setup(() => answer);
    const e = await failure(adapter.create(createRequest));
    expect(e.kind).toBe(kind);
    expect(sent).toHaveLength(1);
    expect(inspect(e)).not.toContain(CUSTOMER_STREET);
  });

  it("409 → uses the delivery already made with our id; unreadable → UNKNOWN_OUTCOME", async () => {
    const taken = (then: Response) => setup((s) => (s.method === "POST" ? json(409, error("duplicate_delivery_id")) : then));
    expect(await taken(json(200, delivery({ delivery_status: "confirmed" }))).adapter.create(createRequest)).toMatchObject({ status: "ASSIGNED" });
    expect((await failure(taken(json(404, error("unknown_delivery_id"))).adapter.create(createRequest))).kind).toBe("UNKNOWN_OUTCOME");
    expect((await failure(taken(json(500, {})).adapter.create(createRequest))).kind).toBe("UNKNOWN_OUTCOME");
  });
});

describe("DoorDash Drive get and cancel", () => {
  it("404 with DoorDash's own error means there is none, unless the create may still be running", async () => {
    const { adapter } = setup(() => json(404, error("unknown_delivery_id")));
    expect(await adapter.get(EXTERNAL_ID)).toBeNull();
    expect(await adapter.get(EXTERNAL_ID, { requestedAt: new Date(NOW.getTime() - 121_000) })).toBeNull();
    expect((await failure(adapter.get(EXTERNAL_ID, { requestedAt: new Date(NOW.getTime() - 5_000) }))).kind).toBe("UNKNOWN_OUTCOME");
  });

  it.each([
    ["a 404 from something else", new Response("<html>", { status: 404 }), "UNKNOWN_OUTCOME"], ["a refused key", json(401, error("unauthorized")), "UNKNOWN_OUTCOME"],
    ["server error", json(502, {}), "TRANSIENT"], ["an unaccepted quote", json(200, delivery({ delivery_status: "quote" })), "UNKNOWN_OUTCOME"],
  ])("%s is never null and never REJECTED", async (_name, answer, kind) => {
    expect((await failure(setup(() => answer).adapter.get(EXTERNAL_ID))).kind).toBe(kind);
  });

  it.each([
    ["created", "REQUESTED"], ["confirmed", "ASSIGNED"], ["enroute_to_pickup", "ASSIGNED"], ["arrived_at_pickup", "AT_PICKUP"], ["picked_up", "PICKED_UP"],
    ["enroute_to_dropoff", "PICKED_UP"], ["arrived_at_dropoff", "AT_DROPOFF"], ["delivered", "DELIVERED"], ["cancelled", "CANCELED"],
  ])("%s → %s, first name and vehicle only", async (delivery_status, status) => {
    const { adapter } = setup(() => json(200, delivery({ delivery_status, dasher_name: "John D.", dasher_dropoff_phone_number: "+16504379788", dasher_vehicle_make: "Honda", dasher_vehicle_model: "Civic" })));
    const snap = await adapter.get(EXTERNAL_ID);
    expect(snap).toMatchObject({ status, courierFirstName: "John", courierVehicle: "Honda Civic" });
    expect(JSON.stringify(snap)).not.toContain("6504379788");
  });

  it("cancels until a Dasher is assigned (409 → REJECTED) and believes only a cancelled answer", async () => {
    const { adapter, sent } = setup(() => json(200, delivery({ delivery_status: "cancelled" })));
    expect((await adapter.cancel(EXTERNAL_ID, "order_canceled")).status).toBe("CANCELED");
    expect(`${sent[0]?.method} ${sent[0]?.url.pathname}`).toBe(`PUT /drive/v2/deliveries/${EXTERNAL_ID}/cancel`);
    expect((await failure(setup(() => json(409, error("cancel_not_allowed"))).adapter.cancel(EXTERNAL_ID, "x"))).kind).toBe("REJECTED");
    expect((await failure(setup(() => json(200, delivery())).adapter.cancel(EXTERNAL_ID, "x"))).kind).toBe("UNKNOWN_OUTCOME");
  });

  it("check: DoorDash not knowing a made-up delivery proves the keys; refused keys are REJECTED", async () => {
    const good = setup(() => json(404, error("unknown_delivery_id")));
    await good.adapter.check();
    expect(good.sent.map((s) => s.method)).toEqual(["GET"]);
    expect((await failure(setup(() => json(401, error("authentication_error"))).adapter.check())).kind).toBe("REJECTED");
    expect((await failure(setup(() => "TIMEOUT").adapter.check())).kind).toBe("TRANSIENT");
  });

  it("an id that would change the address is never sent, and keys are never printed", async () => {
    const { adapter, sent } = setup(() => json(200, delivery()));
    expect((await failure(adapter.get("../stores"))).kind).toBe("UNKNOWN_OUTCOME");
    expect((await failure(adapter.create({ ...createRequest, externalId: "a/b" }))).kind).toBe("REJECTED");
    expect(sent).toHaveLength(0);
    expect(inspect(adapter, { depth: 9, showHidden: true })).not.toContain(account.credentials.signingSecret);
  });
});
