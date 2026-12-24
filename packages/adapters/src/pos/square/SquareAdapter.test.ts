// SquareAdapter against a fake fetch: POS-003 (idempotency key passthrough), POS-004 (lookup), POS-005 (price check).
import { describe, expect, it } from "vitest";
import { PosAdapterError } from "../posAdapterError.ts";
import type { PosConnectionRef, PosOrderDTO } from "../types.ts";
import { SquareAdapter, SQUARE_CATALOG_TYPES } from "./SquareAdapter.ts";
import type { FetchLike } from "./squareHttp.ts";

interface Call { readonly method: string; readonly path: string; readonly query: string; readonly body: Record<string, unknown> | null }
type Handler = (call: Call) => Response;

const conn: PosConnectionRef = { id: "conn_1", provider: "SQUARE", externalMerchantId: "SYNTH_MERCHANT", externalLocationId: "SYNTH_LOC_MAIN", accessToken: "test-token" };
const NOW = new Date("2026-12-21T18:00:00Z");
const EFFECT_KEY = "pos:0194f0c2-7d3e-7a10-9c11-0a1b2c3d4e5f:1";
const order: PosOrderDTO = {
  shortCode: "K7P-2QX",
  lines: [{ externalVariationId: "SYNTH_VAR_BS_LARGE", quantity: 2, name: "Brown sugar milk", priceCents: 657, modifiers: [{ externalModifierId: "SYNTH_MOD_PEARLS", quantity: 1, name: "Pearls", priceCents: 75 }] }],
  fulfillment: { type: "PICKUP", recipientFirstName: "Maria Lee", readyAt: null, prepTimeMinutes: 15 },
  foodSubtotalCents: 1465, foodTaxCents: 190, placedAt: NOW, cutlery: false, hasNotes: false,
};

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

function setup(handler: Handler): { adapter: SquareAdapter; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const u = new URL(url);
    const call: Call = { method: init.method ?? "GET", path: u.pathname, query: u.search, body: typeof init.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null };
    calls.push(call);
    return handler(call);
  };
  const adapter = new SquareAdapter({ environment: "sandbox", webhookSignatureKey: "k", webhookNotificationUrl: "https://example.test/hook", clock: { now: () => NOW }, fetch });
  return { adapter, calls };
}

const createdOrder = { id: "SQ_ORDER_1", state: "OPEN", version: 1, total_money: { amount: 1465, currency: "CAD" }, fulfillments: [{ uid: "F1", type: "PICKUP", state: "PROPOSED" }] };

function happyPath(call: Call): Response {
  if (call.path === "/v2/orders") return ok({ order: createdOrder });
  if (call.path === "/v2/payments") return ok({ payment: { id: "PAY_1", status: "APPROVED" } });
  if (call.path === "/v2/orders/SQ_ORDER_1/pay") return ok({ order: { ...createdOrder, version: 2, tenders: [{ id: "T1" }] } });
  return new Response("{}", { status: 404 });
}

describe("SquareAdapter.submitOrder", () => {
  it("creates the order with idempotency_key = effectKey, then records an EXTERNAL payment and pays the order", async () => {
    const { adapter, calls } = setup(happyPath);
    const result = await adapter.submitOrder(conn, order, EFFECT_KEY);
    expect(calls.map((c) => c.path)).toEqual(["/v2/orders", "/v2/payments", "/v2/orders/SQ_ORDER_1/pay"]);
    const create = calls[0]?.body as { idempotency_key: string; order: Record<string, unknown> };
    expect(create.idempotency_key).toBe(EFFECT_KEY);
    expect(create.order).toMatchObject({
      location_id: "SYNTH_LOC_MAIN", reference_id: "K7P-2QX", source: { name: "DJL Order" }, state: "OPEN", metadata: { maple_effect_key: EFFECT_KEY },
      line_items: [{ catalog_object_id: "SYNTH_VAR_BS_LARGE", quantity: "2", modifiers: [{ catalog_object_id: "SYNTH_MOD_PEARLS", quantity: "1" }] }],
      fulfillments: [{ type: "PICKUP", pickup_details: { recipient: { display_name: "Maria" }, schedule_type: "ASAP", prep_time_duration: "PT15M" } }],
    });
    expect(JSON.stringify(create)).not.toContain("Lee"); // first name only
    const pay = calls[1]?.body as Record<string, unknown>;
    expect(pay).toMatchObject({ source_id: "EXTERNAL", amount_money: { amount: 1465, currency: "CAD" }, order_id: "SQ_ORDER_1", autocomplete: false, external_details: { type: "EXTERNAL", source: "DJL Order" } });
    expect(String(pay.idempotency_key).length).toBeLessThanOrEqual(45);
    expect(calls[2]?.body).toMatchObject({ payment_ids: ["PAY_1"] });
    expect(result).toEqual({ externalOrderId: "SQ_ORDER_1", status: { externalOrderId: "SQ_ORDER_1", state: "OPEN", fulfillmentState: "PROPOSED", paidExternally: true } });
  });

  it("a retry with the same effect key sends identical idempotency keys at every step", async () => {
    const a = setup(happyPath);
    const b = setup(happyPath);
    await a.adapter.submitOrder(conn, order, EFFECT_KEY);
    await b.adapter.submitOrder(conn, order, EFFECT_KEY);
    expect(a.calls.map((c) => c.body?.idempotency_key)).toEqual(b.calls.map((c) => c.body?.idempotency_key));
  });

  it("replay of an already-paid order stops after CreateOrder", async () => {
    const { adapter, calls } = setup(() => ok({ order: { ...createdOrder, tenders: [{ id: "T1" }] } }));
    const result = await adapter.submitOrder(conn, order, EFFECT_KEY);
    expect(calls).toHaveLength(1);
    expect(result.status.paidExternally).toBe(true);
  });

  it("DELIVERY goes to Square as a PICKUP for the courier, scheduled when readyAt is set", async () => {
    const { adapter, calls } = setup(happyPath);
    await adapter.submitOrder(conn, { ...order, fulfillment: { type: "DELIVERY", recipientFirstName: "Wei", readyAt: "2026-12-21T19:00:00Z", prepTimeMinutes: 15 } }, EFFECT_KEY);
    const fulfillment = ((calls[0]?.body as { order: { fulfillments: Array<Record<string, unknown>> } }).order.fulfillments)[0];
    expect(fulfillment).toMatchObject({ type: "PICKUP", pickup_details: { schedule_type: "SCHEDULED", pickup_at: "2026-12-21T19:00:00Z", recipient: { display_name: "Wei" } } });
    expect(JSON.stringify(fulfillment)).toContain("courier");
  });

  it("5xx on CreateOrder → UNAVAILABLE with outcomeUnknown so core looks up before retrying", async () => {
    const { adapter } = setup(() => new Response("{}", { status: 502 }));
    await expect(adapter.submitOrder(conn, order, EFFECT_KEY)).rejects.toMatchObject({ kind: "UNAVAILABLE", outcomeUnknown: true });
  });

  it("rejects invalid input before sending anything", async () => {
    const { adapter, calls } = setup(happyPath);
    await expect(adapter.submitOrder(conn, { ...order, lines: [] }, EFFECT_KEY)).rejects.toMatchObject({ kind: "REJECTED", outcomeUnknown: false });
    await expect(adapter.submitOrder(conn, order, "x".repeat(193))).rejects.toBeInstanceOf(PosAdapterError);
    expect(calls).toHaveLength(0);
  });
});

describe("SquareAdapter.lookupOrder", () => {
  const ours = { id: "SQ_ORDER_9", state: "OPEN", metadata: { maple_effect_key: EFFECT_KEY }, fulfillments: [{ state: "RESERVED" }] };
  const other = { id: "SQ_ORDER_8", state: "OPEN", metadata: { maple_effect_key: "pos:other:1" } };

  it("searches DJL Order-sourced orders at the location since the hint and matches our metadata key, across pages", async () => {
    const { adapter, calls } = setup((call) => (call.body?.cursor ? ok({ orders: [ours] }) : ok({ orders: [other], cursor: "c2" })));
    const status = await adapter.lookupOrder(conn, EFFECT_KEY, { createdAfter: new Date("2026-12-21T17:00:00Z") });
    expect(status).toEqual({ externalOrderId: "SQ_ORDER_9", state: "OPEN", fulfillmentState: "RESERVED", paidExternally: false });
    expect(calls[0]?.body).toMatchObject({
      location_ids: ["SYNTH_LOC_MAIN"],
      query: { filter: { source_filter: { source_names: ["DJL Order"] }, date_time_filter: { created_at: { start_at: "2026-12-21T16:50:00.000Z" } } }, sort: { sort_field: "CREATED_AT" } },
    });
    expect(calls[1]?.body?.cursor).toBe("c2");
  });

  it("returns null only when every page was read (proven absent)", async () => {
    const { adapter } = setup(() => ok({ orders: [other] }));
    expect(await adapter.lookupOrder(conn, EFFECT_KEY)).toBeNull();
  });

  it("throws (inconclusive) when the page budget runs out", async () => {
    const { adapter } = setup(() => ok({ orders: [other], cursor: "more" }));
    await expect(adapter.lookupOrder(conn, EFFECT_KEY)).rejects.toMatchObject({ kind: "UNAVAILABLE" });
  });
});

describe("SquareAdapter other operations", () => {
  describe("taking a ticket back", () => {
    const ask = { externalOrderId: "SQ_ORDER_1", shortCode: "K7P-2QX" };
    const ticket = (o: Record<string, unknown> = {}) => ({ id: "SQ_ORDER_1", version: 3, state: "OPEN", tenders: [{ id: "T1" }], fulfillments: [{ uid: "F1", type: "PICKUP", state: "PROPOSED" }], ...o });
    const canceled = [{ uid: "F1", type: "PICKUP", state: "CANCELED" }];

    it("paid (as every finished ticket is): only the fulfillment is canceled, because Square refuses CANCELED on a paid order", async () => {
      const { adapter, calls } = setup((c) => ok({ order: c.method === "GET" ? ticket() : ticket({ version: 4, fulfillments: canceled }) }));
      expect(await adapter.cancelOrder(conn, ask)).toEqual({ confirmed: true });
      const sent = calls[1]?.body as { order: Record<string, unknown> };
      expect(sent.order).toMatchObject({ version: 3, fulfillments: [{ uid: "F1", state: "CANCELED" }] });
      expect(sent.order).not.toHaveProperty("state");
    });

    it("not paid yet: the whole order is canceled", async () => {
      const { adapter, calls } = setup((c) => ok({ order: c.method === "GET" ? ticket({ tenders: [] }) : ticket({ state: "CANCELED" }) }));
      expect(await adapter.cancelOrder(conn, ask)).toEqual({ confirmed: true });
      expect(calls[1]?.body).toMatchObject({ order: { state: "CANCELED" } });
    });

    it("already taken back: nothing is written; already handed over: refused", async () => {
      const back = setup(() => ok({ order: ticket({ state: "COMPLETED", fulfillments: canceled }) }));
      expect(await back.adapter.cancelOrder(conn, ask)).toEqual({ confirmed: true });
      expect(back.calls).toHaveLength(1);
      const made = setup(() => ok({ order: ticket({ state: "COMPLETED", fulfillments: [{ uid: "F1", state: "COMPLETED" }] }) }));
      await expect(made.adapter.cancelOrder(conn, ask)).rejects.toMatchObject({ kind: "REJECTED" });
      expect(made.calls).toHaveLength(1);
    });

    it("a 200 that changed nothing is not a yes; another version is another request", async () => {
      let version = 3;
      const { adapter, calls } = setup(() => ok({ order: ticket({ version }) }));
      await expect(adapter.cancelOrder(conn, ask)).rejects.toMatchObject({ outcomeUnknown: true });
      version = 4;
      await expect(adapter.cancelOrder(conn, ask)).rejects.toMatchObject({ outcomeUnknown: true });
      expect(calls[1]?.body?.["idempotency_key"]).not.toBe(calls[3]?.body?.["idempotency_key"]);
    });
  });

  it("validateOrder sums variation and modifier totals from CalculateOrder (POS-005)", async () => {
    const calc = { order: { line_items: [{ variation_total_price_money: { amount: 1390, currency: "CAD" }, modifiers: [{ total_price_money: { amount: 150, currency: "CAD" } }] }] } };
    const { adapter, calls } = setup(() => ok(calc));
    expect(await adapter.validateOrder(conn, order)).toEqual({ posSubtotalCents: 1540, matches: false });
    expect(await adapter.validateOrder(conn, { ...order, foodSubtotalCents: 1539 })).toEqual({ posSubtotalCents: 1540, matches: true });
    expect(calls[0]?.path).toBe("/v2/orders/calculate");
  });

  it("fetchCatalog asks for explicit types, passes the cursor, and reports the highest version", async () => {
    const { adapter, calls } = setup(() => ok({ objects: [{ id: "A", version: 5 }, { id: "B", version: 9 }], cursor: "next" }));
    const page = await adapter.fetchCatalog(conn, "c1");
    expect(page).toMatchObject({ cursor: "next", versionRef: "9" });
    expect(new URLSearchParams(calls[0]?.query).get("types")).toBe(SQUARE_CATALOG_TYPES);
    expect(new URLSearchParams(calls[0]?.query).get("cursor")).toBe("c1");
  });

  it("declares capabilities and refuses AVAILABILITY explicitly", async () => {
    const { adapter } = setup(happyPath);
    expect([...adapter.capabilities()].sort()).toEqual(["CANCEL_ORDER", "LOOKUP_ORDER", "READ_CATALOG", "STATUS_EVENTS", "VALIDATE_ORDER", "WRITE_ORDER"]);
    await expect(adapter.fetchAvailability(conn)).rejects.toMatchObject({ kind: "UNSUPPORTED" });
  });
});
