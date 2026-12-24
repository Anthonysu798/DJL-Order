// Uber Direct against a scripted provider. Answers follow Uber's OpenAPI file (uber/uber-direct-sdk).
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { createRequest, CUSTOMER_PHONE, CUSTOMER_STREET, EXTERNAL_ID, failure, fakeProvider, json, NOW, quoteRequest, type Sent } from "../courierFixtures.test-support.ts";
import type { UberDirectAccountRef } from "../types.ts";
import { uberDirectFactory } from "./UberDirectAdapter.ts";
import { MAX_PAGES } from "./uberLookup.ts";

const account: UberDirectAccountRef = {
  provider: "UBER_DIRECT", externalCustomerId: "a11e6f29-6850-4d8d-b88d-0ae69cec1111", externalStoreId: "str_1", livemode: true,
  credentials: { clientId: "client-1", clientSecret: "uber-secret-1" },
};
const delivery = (over: Record<string, unknown> = {}) => ({
  id: "del_abc-1", kind: "delivery", status: "pending", external_id: EXTERNAL_ID, live_mode: true, courier_imminent: false, courier: null, fee: 1189, tip: 300, currency: "cad",
  tracking_url: "https://www.ubereats.com/orders/62105936", pickup_eta: "2027-01-15T17:20:00Z", dropoff_eta: "2027-01-15T17:45:00.123Z", ...over,
});
const quoted = { kind: "delivery_quote", id: "dqt_quote1", created: "2027-01-15T17:00:00Z", expires: "2027-01-15T17:15:00Z", fee: 889, currency: "cad", currency_type: "CAD", dropoff_eta: "2027-01-15T17:45:00Z", duration: 45, pickup_duration: 20 };
const error = (code: string, metadata?: unknown) => ({ code, message: `secret text about ${CUSTOMER_STREET}`, kind: "error", metadata });

type Handler = Parameters<typeof fakeProvider>[0];
function setup(answer: Handler, over: Partial<UberDirectAccountRef> = {}, timeoutMs = 50) {
  const provider = fakeProvider((s) => (s.url.hostname === "auth.uber.com" ? json(200, { access_token: "tok-1", expires_in: 2_592_000, token_type: "Bearer", scope: "eats.deliveries" }) : answer(s)));
  const adapter = uberDirectFactory({ fetch: provider.fetch, now: () => NOW, timeoutMs })({ ...account, ...over });
  const calls = () => provider.sent.filter((s) => s.url.hostname === "api.uber.com");
  return { adapter, calls };
}
const isCreate = (s: Sent) => s.method === "POST" && s.url.pathname.endsWith("/deliveries");

describe("Uber Direct quote (05 §3.3)", () => {
  it("sends both addresses as JSON text with the unit apart, and returns integer cents and times", async () => {
    const { adapter, calls } = setup(() => json(200, quoted));
    expect(await adapter.quote(quoteRequest)).toEqual({
      externalQuoteId: "dqt_quote1", feeCents: 889, pickupEta: new Date("2027-01-15T17:20:00Z"), dropoffEta: new Date("2027-01-15T17:45:00Z"), expiresAt: new Date("2027-01-15T17:15:00Z"),
    });
    const [sent] = calls();
    expect(sent?.url.pathname).toBe(`/v1/customers/${account.externalCustomerId}/delivery_quotes`);
    expect(sent?.headers.get("authorization")).toBe("Bearer tok-1");
    expect(JSON.parse(sent?.json["dropoff_address"] as string)).toEqual({ street_address: [CUSTOMER_STREET, "Unit 5"], city: "Toronto", state: "ON", zip_code: "M5S 1A1", country: "CA" });
    expect(sent?.json).toMatchObject({ pickup_ready_dt: "2027-01-15T17:20:00.000Z", manifest_total_value: 2500, external_store_id: "str_1" });
  });

  it("asks nothing without a street, and leaves a past pickup time out", async () => {
    const { adapter, calls } = setup(() => json(200, quoted));
    expect(await failure(adapter.quote({ ...quoteRequest, dropoff: { ...quoteRequest.dropoff, line1: undefined } }))).toMatchObject({ kind: "REJECTED", providerCode: "address_required" });
    expect(calls()).toHaveLength(0);
    await adapter.quote({ ...quoteRequest, pickupReadyAt: NOW });
    expect(calls()[0]?.json).not.toHaveProperty("pickup_ready_dt");
  });

  it.each([
    ["no courier", json(400, error("address_undeliverable_limited_couriers")), "REJECTED"], ["rate limit", json(429, error("customer_limited")), "TRANSIENT"],
    ["server error", json(503, error("service_unavailable")), "TRANSIENT"], ["timeout", "TIMEOUT" as const, "TRANSIENT"],
    ["US dollars", json(200, { ...quoted, currency: "usd", currency_type: "USD" }), "REJECTED"], ["a fee with decimals", json(200, { ...quoted, fee: 8.89 }), "TRANSIENT"],
  ])("%s → %s", async (_name, answer, kind) => {
    expect((await failure(setup(() => answer).adapter.quote(quoteRequest))).kind).toBe(kind);
  });
});

describe("Uber Direct create (05 §4.2, EC-261)", () => {
  it("carries our id twice as a guard, only the allowed facts, and takes the tip out of the cost", async () => {
    const { adapter, calls } = setup(() => json(200, delivery()));
    const snap = await adapter.create(createRequest);
    expect(snap).toMatchObject({ externalId: EXTERNAL_ID, providerDeliveryId: "del_abc-1", status: "REQUESTED", costCents: 889, trackingUrl: "https://www.ubereats.com/orders/62105936" });
    const body = calls()[0]?.json ?? {};
    expect(body).toMatchObject({
      idempotency_key: EXTERNAL_ID, external_id: EXTERNAL_ID, manifest_reference: "A7K2", quote_id: "dqt_quote1", tip: 300, manifest_total_value: 2500,
      deliverable_action: "deliverable_action_meet_at_door", undeliverable_action: "discard", manifest_items: [{ name: "Beef noodle soup", quantity: 2 }],
    });
    expect(body["dropoff_notes"]).toMatch(/^Buzz 5 x+$/);
    expect(body["dropoff_notes"]).toHaveLength(280);
    expect(body).not.toHaveProperty("test_specifications");
  });

  it("asks for the robot courier only in test mode", async () => {
    const { adapter, calls } = setup(() => json(200, delivery({ live_mode: false })), { livemode: false });
    await adapter.create({ ...createRequest, dropoff: { ...createRequest.dropoff, contactless: true } });
    expect(calls()[0]?.json).toMatchObject({ test_specifications: { robo_courier_specification: { mode: "auto" } }, undeliverable_action: "leave_at_door" });
  });

  it.each([
    ["timeout", "TIMEOUT" as const, "UNKNOWN_OUTCOME"], ["network error", "NETWORK" as const, "UNKNOWN_OUTCOME"], ["500", json(500, error("unknown_error")), "UNKNOWN_OUTCOME"],
    ["408", json(408, error("request_timeout")), "UNKNOWN_OUTCOME"], ["400 that is really a timeout", json(400, error("request_timeout")), "UNKNOWN_OUTCOME"],
    ["quote already used", json(400, error("used_quote")), "UNKNOWN_OUTCOME"], ["redirect", new Response(null, { status: 302, headers: { location: "https://evil.example" } }), "UNKNOWN_OUTCOME"],
    ["success we cannot read", new Response("<html>", { status: 200 }), "UNKNOWN_OUTCOME"], ["a status we do not know", json(200, delivery({ status: "teleported" })), "UNKNOWN_OUTCOME"],
    ["another order's delivery", json(200, delivery({ external_id: "mpl-other-1" })), "UNKNOWN_OUTCOME"], ["a test delivery on a live account", json(200, delivery({ live_mode: false })), "UNKNOWN_OUTCOME"],
    ["bad address", json(400, error("address_undeliverable")), "REJECTED"], ["blocked account", json(403, error("customer_blocked")), "REJECTED"], ["429", json(429, error("customer_limited")), "TRANSIENT"],
  ])("%s → one request, %s", async (_name, answer, kind) => {
    const { adapter, calls } = setup(() => answer);
    const e = await failure(adapter.create(createRequest));
    expect(e.kind).toBe(kind);
    expect(calls()).toHaveLength(1);
    expect(inspect(e)).not.toMatch(new RegExp(`${CUSTOMER_STREET}|uber-secret|tok-1|${CUSTOMER_PHONE.slice(1)}`));
  });

  it("409 → uses the delivery that is already there, but never another order's", async () => {
    const answer = (existing: unknown): Handler => (s) => (isCreate(s) ? json(409, error("duplicate_delivery", { delivery_id: "del_abc-1" })) : json(200, existing));
    const ours = setup(answer(delivery({ status: "pickup" })));
    expect(await ours.adapter.create(createRequest)).toMatchObject({ providerDeliveryId: "del_abc-1", status: "ASSIGNED" });
    expect(ours.calls().map((c) => c.method)).toEqual(["POST", "GET"]);
    expect((await failure(setup(answer(delivery({ external_id: "mpl-other-1" }))).adapter.create(createRequest))).kind).toBe("REJECTED");
    expect((await failure(setup(answer({})).adapter.create(createRequest))).kind).toBe("UNKNOWN_OUTCOME");
    expect((await failure(setup((s) => (isCreate(s) ? json(409, error("duplicate_delivery")) : json(500, {}))).adapter.create(createRequest))).kind).toBe("UNKNOWN_OUTCOME");
  });
});

describe("Uber Direct lookup by our id (05 §4.4)", () => {
  const settled = { requestedAt: new Date(NOW.getTime() - 3 * 60_000) };
  const others = (from: number, n: number) => Array.from({ length: n }, (_, i) => delivery({ id: `del_o${from + i}`, external_id: `mpl-o${from + i}` }));
  const listed = (all: unknown[]): Handler => (s) => {
    if (s.url.searchParams.get("filter") === "ongoing") return json(200, { data: [] });
    const offset = Number(s.url.searchParams.get("offset"));
    return json(200, { data: all.slice(offset, offset + 30), total_count: -1 });
  };

  it("finds it on a later page, even when Uber sends fewer than we asked for", async () => {
    const { adapter } = setup(listed([...others(0, 45), delivery({ status: "dropoff", courier_imminent: true })]), {}, 2_000);
    expect(await adapter.get(EXTERNAL_ID)).toMatchObject({ providerDeliveryId: "del_abc-1", status: "AT_DROPOFF" });
  });

  it("null only after the whole list, and only once the create must have ended", async () => {
    const { adapter } = setup(listed(others(0, 45)), {}, 2_000);
    expect(await adapter.get(EXTERNAL_ID, settled)).toBeNull();
    expect((await failure(adapter.get(EXTERNAL_ID))).kind).toBe("UNKNOWN_OUTCOME");
    expect((await failure(adapter.get(EXTERNAL_ID, { requestedAt: new Date(NOW.getTime() - 30_000) }))).kind).toBe("UNKNOWN_OUTCOME");
  });

  it.each([
    ["the same page again", () => json(200, { data: others(0, 5) })], ["an entry without an id", (s: Sent) => json(200, { data: s.url.searchParams.get("offset") === "0" ? [{}, ...others(0, 2)] : [] })],
    ["a list that never ends", (s: Sent) => json(200, { data: others(Number(s.url.searchParams.get("offset")), 3) })], ["a refused key", () => json(401, error("unauthorized"))], ["another shape", () => json(200, [])],
  ])("%s proves nothing: never null, never REJECTED", async (_name, answer) => {
    const { adapter, calls } = setup(answer, {}, 2_000);
    expect((await failure(adapter.get(EXTERNAL_ID, settled))).kind).toBe("UNKNOWN_OUTCOME");
    expect(calls().length).toBeLessThanOrEqual(2 * MAX_PAGES);
  });

  it("reads by Uber's id when known; a 404 there is not proof either", async () => {
    const ok = setup(() => json(200, delivery({ status: "pickup", courier: { name: "Sam D.", vehicle_type: "bicycle", phone_number: "+15550001111" } })));
    const snap = await ok.adapter.get(EXTERNAL_ID, { providerDeliveryId: "del_abc-1" });
    expect(ok.calls()).toHaveLength(1);
    expect(snap).toMatchObject({ status: "ASSIGNED", courierFirstName: "Sam", courierVehicle: "Bike", costCents: null });
    expect(JSON.stringify(snap)).not.toContain("5550001111");
    expect((await failure(setup(() => json(404, error("delivery_not_found"))).adapter.get(EXTERNAL_ID, { ...settled, providerDeliveryId: "del_abc-1" }))).kind).toBe("UNKNOWN_OUTCOME");
    const odd = setup(() => json(200, delivery()));
    expect((await failure(odd.adapter.get(EXTERNAL_ID, { providerDeliveryId: "../../x" }))).kind).toBe("UNKNOWN_OUTCOME");
    expect(odd.calls()).toHaveLength(0);
  });

  it("the same facts give the same event id; new facts a new one", async () => {
    const read = (over: Record<string, unknown>) => setup(() => json(200, delivery(over))).adapter.get(EXTERNAL_ID, { providerDeliveryId: "del_abc-1" });
    const [a, b, c] = [await read({}), await read({ updated: "2027-01-15T17:05:00Z" }), await read({ status: "pickup" })];
    expect(a?.eventId).toBe(b?.eventId);
    expect(a?.eventId).not.toBe(c?.eventId);
  });

  it.each([
    ["pending", true, "REQUESTED"], ["pickup", false, "ASSIGNED"], ["pickup", true, "AT_PICKUP"], ["pickup_complete", true, "PICKED_UP"], ["dropoff", false, "PICKED_UP"],
    ["dropoff", true, "AT_DROPOFF"], ["delivered", false, "DELIVERED"], ["canceled", false, "CANCELED"], ["returned", false, "RETURNED"],
  ])("%s (close: %s) → %s", async (status, courier_imminent, expected) => {
    const { adapter } = setup(() => json(200, delivery({ status, courier_imminent })));
    expect((await adapter.get(EXTERNAL_ID, { providerDeliveryId: "del_abc-1" }))?.status).toBe(expected);
  });

  it("drops a tracking link to another site and a name that is not a name", async () => {
    const { adapter } = setup(() => json(200, delivery({ tracking_url: "https://ubereats.com.evil.example/x", courier: { name: "<b>\u202E", vehicle_type: "rocket" } })));
    expect(await adapter.get(EXTERNAL_ID, { providerDeliveryId: "del_abc-1" })).toMatchObject({ trackingUrl: null, courierFirstName: "b", courierVehicle: null });
  });
});

describe("Uber Direct cancel", () => {
  const known = { providerDeliveryId: "del_abc-1" };
  it("cancels by Uber's id and believes only a canceled answer", async () => {
    const ok = setup(() => json(200, delivery({ status: "canceled" })));
    expect((await ok.adapter.cancel(EXTERNAL_ID, "order_canceled", known)).status).toBe("CANCELED");
    expect(ok.calls()[0]).toMatchObject({ method: "POST", body: "" });
    expect(ok.calls()[0]?.url.pathname).toMatch(/\/deliveries\/del_abc-1\/cancel$/);
    expect((await failure(setup(() => json(200, delivery({ status: "pickup" }))).adapter.cancel(EXTERNAL_ID, "x", known))).kind).toBe("UNKNOWN_OUTCOME");
    expect((await failure(setup(() => json(400, error("noncancelable_delivery"))).adapter.cancel(EXTERNAL_ID, "x", known))).kind).toBe("REJECTED");
    expect((await failure(setup(() => "TIMEOUT").adapter.cancel(EXTERNAL_ID, "x", known))).kind).toBe("UNKNOWN_OUTCOME");
  });

  it("finds the id first when it is not known", async () => {
    const { adapter, calls } = setup((s) => (s.method === "GET" ? json(200, { data: [delivery()] }) : json(200, delivery({ status: "canceled" }))));
    expect((await adapter.cancel(EXTERNAL_ID, "order_canceled")).status).toBe("CANCELED");
    expect(calls().map((c) => c.method)).toEqual(["GET", "POST"]);
  });
});

describe("Uber Direct account", () => {
  it("check: one read, no booking; a refused account or key is REJECTED, silence is not", async () => {
    const good = setup(() => json(200, { data: [] }));
    await good.adapter.check();
    expect(good.calls().map((c) => `${c.method} ${c.url.pathname}${c.url.search}`)).toEqual([`GET /v1/customers/${account.externalCustomerId}/deliveries?limit=1`]);
    expect(await failure(setup(() => json(403, error("customer_suspended"))).adapter.check())).toMatchObject({ kind: "REJECTED", providerCode: "customer_suspended" });
    expect((await failure(setup(() => json(401, error("unauthorized"))).adapter.check())).kind).toBe("REJECTED");
    expect((await failure(setup(() => "TIMEOUT").adapter.check())).kind).toBe("TRANSIENT");
    expect((await failure(setup(() => json(503, {})).adapter.check())).kind).toBe("TRANSIENT");
  });

  it("refuses an id that would change the address, and never prints its keys", () => {
    const factory = uberDirectFactory({ now: () => NOW });
    expect(() => factory({ ...account, externalCustomerId: "../x" })).toThrow(/invalid_account/);
    expect(inspect(factory(account), { depth: 9, showHidden: true })).not.toContain("uber-secret-1");
  });
});
