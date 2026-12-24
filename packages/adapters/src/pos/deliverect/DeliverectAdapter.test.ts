// Deliverect's channel API against a fake fetch, on the shapes in their docs (02 §10.5): one token for all, an order that
// can't print twice or be charged twice, nothing personal but the first name, and what an answer does and doesn't mean.
import { describe, expect, it } from "vitest";
import type { FetchLike } from "../square/squareHttp.ts";
import type { PosConnectionRef, PosOrderDTO } from "../types.ts";
import { DeliverectAdapter } from "./DeliverectAdapter.ts";
import { optionId } from "./deliverectText.ts";

const ORDER_ID = "0194f0c2-7d3e-7a10-9c11-0a1b2c3d4e5f";
const LINK = "61aa00000000000000000c03";
let now = new Date("2027-01-15T17:00:00Z");
const conn: PosConnectionRef = { id: "c", provider: "DELIVERECT", externalMerchantId: "5caa000000000000000000b8", externalLocationId: LINK, accessToken: "" };
const order: PosOrderDTO = {
  shortCode: "K7P-2QX", foodSubtotalCents: 4200, foodTaxCents: 546, placedAt: now, cutlery: true, hasNotes: true,
  lines: [{ externalVariationId: "NDL-01", quantity: 2, name: "Beef noodle soup", priceCents: 1500, modifiers: [{ externalModifierId: optionId("MG-SIZE", "SZ-L"), quantity: 1, name: "Large", priceCents: 300 }, { externalModifierId: optionId("MG-TOP", "TOP-EGG"), quantity: 2, name: "Egg", priceCents: 150 }] }],
  fulfillment: { type: "DELIVERY", recipientFirstName: "Maria Lee", readyAt: "2027-01-15T17:25:00.000Z", prepTimeMinutes: 15 },
};

function setup(answer: (path: string, n: number) => Response | Promise<Response> = () => new Response("{}", { status: 201 })) {
  const calls: { path: string; url: string; auth: string | null; body: Record<string, unknown> }[] = [];
  let tokens = 0;
  const fetch: FetchLike = async (url, init) => {
    const path = new URL(url).pathname;
    calls.push({ path, url, auth: new Headers(init.headers).get("authorization"), body: JSON.parse(String(init.body)) as Record<string, unknown> });
    if (path === "/oauth/token") { const r = await answer(path, calls.length); return r.status === 201 ? Response.json({ access_token: `tok-${++tokens}`, expires_in: 3600, token_type: "Bearer" }) : r; }
    return answer(path, calls.length);
  };
  return { calls, sent: () => calls.filter((c) => c.path !== "/oauth/token"), adapter: new DeliverectAdapter({ environment: "staging", clientId: "id", clientSecret: "very-secret", channelName: "djlorder", clock: { now: () => now }, fetch }) };
}

describe("sending an order", () => {
  it("our own order id, whole cents, paid online with nothing due, the first name and nothing else about the person", async () => {
    const { adapter, sent } = setup();
    expect((await adapter.submitOrder(conn, order, `pos:${ORDER_ID}`)).externalOrderId).toBe(ORDER_ID);
    expect(sent()[0]?.url).toBe(`https://api.staging.deliverect.com/djlorder/order/${LINK}`);
    expect(sent()[0]?.body).toEqual({
      channelOrderId: ORDER_ID, channelOrderDisplayId: "K7P-2QX", orderType: 2, deliveryIsAsap: true, pickupTime: "2027-01-15T17:25:00Z", estimatedPickupTime: "2027-01-15T17:25:00Z", placedTime: "2027-01-15T17:00:00Z",
      courier: "djlorder", decimalDigits: 2, orderIsAlreadyPaid: true, payment: { amount: 4746, type: 0, due: 0 }, taxes: [{ taxClassId: 0, name: "taxes", total: 546 }], includeCutlery: true, numberOfCustomers: 1,
      items: [{ plu: "NDL-01", name: "Beef noodle soup", price: 1500, quantity: 2, subItems: [{ plu: "SZ-L", name: "Large", price: 300, quantity: 1, subItems: [] }, { plu: "TOP-EGG", name: "Egg", price: 150, quantity: 2, subItems: [] }] }],
      customer: { name: "Maria" }, note: "The customer left a note: see the order on your DJL Order tablet.",
    });
  });

  it("the same request twice carries the same id, so Deliverect drops the second", async () => {
    const { adapter, sent } = setup();
    await adapter.submitOrder(conn, order, `pos:${ORDER_ID}`);
    now = new Date(now.getTime() + 60_000);
    await adapter.submitOrder(conn, order, `pos:${ORDER_ID}`);
    expect(sent()[1]?.body).toEqual(sent()[0]?.body);
  });

  it("never prints another price than the one that was paid, and never sends an order without its id", async () => {
    const { adapter, calls } = setup();
    await expect(adapter.submitOrder(conn, { ...order, foodSubtotalCents: 4300 }, `pos:${ORDER_ID}`)).rejects.toMatchObject({ kind: "REJECTED" });
    await expect(adapter.submitOrder(conn, order, "pos:1")).rejects.toMatchObject({ kind: "REJECTED" });
    expect(calls).toEqual([]);
  });

  it("canceling asks for that one order; the yes comes later", async () => {
    const { adapter, sent } = setup();
    expect(await adapter.cancelOrder(conn, { externalOrderId: ORDER_ID, shortCode: "K7P-2QX" })).toEqual({ confirmed: false });
    expect(sent()[0]?.body).toEqual({ channelOrderId: ORDER_ID, channelOrderDisplayId: "K7P-2QX", cancellationReason: "Canceled on DJL Order", status: 100 });
  });
});

describe("tokens and refusals", () => {
  it("one token for many orders, a new one when it ran out, and the audience is the environment's own address", async () => {
    const { adapter, calls } = setup();
    await Promise.all([1, 2, 3].map(() => adapter.submitOrder(conn, order, `pos:${ORDER_ID}`)));
    expect(calls.filter((c) => c.path === "/oauth/token").map((c) => c.body)).toEqual([{ client_id: "id", client_secret: "very-secret", audience: "https://api.staging.deliverect.com", grant_type: "client_credentials" }]);
    now = new Date(now.getTime() + 3_600_000);
    await adapter.submitOrder(conn, order, `pos:${ORDER_ID}`);
    expect(calls.at(-1)?.auth).toBe("Bearer tok-2");
  });

  it("a refused token is replaced once; refused again is our problem, never the restaurant's", async () => {
    let refuse = 1;
    const { adapter, sent } = setup((path) => (path !== "/oauth/token" && refuse-- > 0 ? new Response("{}", { status: 401 }) : new Response("{}", { status: 201 })));
    await adapter.submitOrder(conn, order, `pos:${ORDER_ID}`);
    expect(sent().map((c) => c.auth)).toEqual(["Bearer tok-1", "Bearer tok-2"]);
    refuse = 5;
    await expect(adapter.submitOrder(conn, order, `pos:${ORDER_ID}`)).rejects.toMatchObject({ kind: "UNAVAILABLE", outcomeUnknown: false, providerCodes: ["OUR_KEYS"] });
    const bad = setup(() => new Response("no", { status: 401 }));
    await expect(bad.adapter.listLocations()).rejects.toMatchObject({ kind: "UNAVAILABLE", outcomeUnknown: false });
  });

  it("no answer or a 5xx: maybe it arrived; 403: this restaurant's link is closed to us; 429: later; errors hold no secret", async () => {
    const say = (r: () => Response) => setup((path) => (path === "/oauth/token" ? new Response("{}", { status: 201 }) : r())).adapter.submitOrder(conn, order, `pos:${ORDER_ID}`).then(() => null, (e: Error) => e);
    expect(await say(() => { throw new Error("socket"); })).toMatchObject({ outcomeUnknown: true });
    expect(await say(() => new Response("{}", { status: 503 }))).toMatchObject({ outcomeUnknown: true });
    expect(await say(() => Response.json({ code: "insufficient_permissions" }, { status: 403 }))).toMatchObject({ kind: "UNAUTHORIZED", outcomeUnknown: false });
    expect(await say(() => new Response("", { status: 429, headers: { "retry-after": "3" } }))).toMatchObject({ kind: "RATE_LIMITED", retryAfterMs: 3000 });
    const refused = await say(() => Response.json({ orderFieldsErrors: { customer: "Maria" } }, { status: 400 }));
    expect(refused).toMatchObject({ kind: "REJECTED", outcomeUnknown: false });
    expect(JSON.stringify(refused) + refused?.message).not.toMatch(/Maria|secret|tok-/);
  });

  it("doesn't pretend to look an order up", async () => {
    const { adapter } = setup();
    expect([...adapter.capabilities()].sort()).toEqual(["AVAILABILITY", "CANCEL_ORDER", "STATUS_EVENTS", "WRITE_ORDER"]);
    await expect(adapter.lookupOrder()).rejects.toMatchObject({ kind: "UNSUPPORTED" });
  });
});
