// The mock twin: exactly-once injection (POS-003), unknown outcome → lookup (POS-004), price guard (POS-005).
import { describe, expect, it } from "vitest";
import { SYNTHETIC_SQUARE_LOCATION_ID, SYNTHETIC_SQUARE_TAX_MAPPING } from "../square/index.ts";
import type { PosConnectionRef, PosOrderDTO } from "../types.ts";
import { MockPosAdapter } from "./MockPosAdapter.ts";

const clock = { now: () => new Date("2026-12-21T18:00:00Z") };
const conn: PosConnectionRef = { id: "conn_mock", provider: "MOCK", externalMerchantId: "M", externalLocationId: SYNTHETIC_SQUARE_LOCATION_ID, accessToken: "unused" };
const order: PosOrderDTO = {
  shortCode: "K7P-2QX",
  lines: [{ externalVariationId: "SYNTH_VAR_BS_REGULAR", quantity: 1, modifiers: [], name: "Brown sugar milk", priceCents: 595 }],
  fulfillment: { type: "PICKUP", recipientFirstName: "Maria", readyAt: null, prepTimeMinutes: 10 },
  foodSubtotalCents: 595, foodTaxCents: 77, placedAt: clock.now(), cutlery: false, hasNotes: false,
};

describe("MockPosAdapter", () => {
  it("POS-003: five concurrent submits with one effect key create exactly one order", async () => {
    const pos = new MockPosAdapter({ clock });
    const results = await Promise.all(Array.from({ length: 5 }, () => pos.submitOrder(conn, order, "pos:o1:1")));
    expect(new Set(results.map((r) => r.externalOrderId)).size).toBe(1);
    expect(pos.createdOrderCount).toBe(1);
    expect(pos.submitCalls.map((c) => c.outcome)).toEqual(["CREATED", "REPLAYED", "REPLAYED", "REPLAYED", "REPLAYED"]);
  });

  it("POS-004: timeout after create is unknown; lookup finds the order and a resubmit does not duplicate", async () => {
    const pos = new MockPosAdapter({ clock });
    pos.failNext("TIMEOUT_AFTER_CREATE");
    await expect(pos.submitOrder(conn, order, "pos:o2:1")).rejects.toMatchObject({ kind: "TIMEOUT", outcomeUnknown: true });
    const found = await pos.lookupOrder(conn, "pos:o2:1");
    expect(found).toMatchObject({ externalOrderId: "mock_ord_1", state: "OPEN" });
    await pos.submitOrder(conn, order, "pos:o2:1");
    expect(pos.createdOrderCount).toBe(1);
  });

  it("timeout before create: lookup proves absence, resubmit with the same key creates once", async () => {
    const pos = new MockPosAdapter({ clock });
    pos.failNext("TIMEOUT_BEFORE_CREATE");
    await expect(pos.submitOrder(conn, order, "pos:o3:1")).rejects.toMatchObject({ outcomeUnknown: true });
    expect(await pos.lookupOrder(conn, "pos:o3:1")).toBeNull();
    await pos.submitOrder(conn, order, "pos:o3:1");
    expect(pos.createdOrderCount).toBe(1);
  });

  it("scripted rejections and rate limits are definite failures", async () => {
    const pos = new MockPosAdapter({ clock });
    pos.failNext("REJECT");
    pos.failNext("RATE_LIMITED");
    await expect(pos.submitOrder(conn, order, "k")).rejects.toMatchObject({ kind: "REJECTED", outcomeUnknown: false });
    await expect(pos.submitOrder(conn, order, "k")).rejects.toMatchObject({ kind: "RATE_LIMITED", retryAfterMs: 1000 });
    expect(pos.createdOrderCount).toBe(0);
  });

  it("serves the synthetic catalog through the Square mapper", async () => {
    const pos = new MockPosAdapter({ clock });
    const page = await pos.fetchCatalog(conn);
    expect(page.cursor).toBeNull();
    const mapped = pos.mapCatalog(page.objects, { locationId: conn.externalLocationId, taxMapping: SYNTHETIC_SQUARE_TAX_MAPPING, now: clock.now() });
    expect(mapped.content.items.length).toBe(5);
  });

  it("price guard, cancel and availability", async () => {
    const pos = new MockPosAdapter({ clock, posPriceDeltaCents: 100 });
    expect(await pos.validateOrder(conn, order)).toEqual({ posSubtotalCents: 695, matches: false });
    const { externalOrderId } = await pos.submitOrder(conn, order, "pos:o4:1");
    await pos.cancelOrder(conn, { externalOrderId, shortCode: "K7P-2QX" });
    expect((await pos.lookupOrder(conn, "pos:o4:1"))?.state).toBe("CANCELED");
    await expect(pos.cancelOrder(conn, { externalOrderId: "nope", shortCode: "K7P-2QX" })).rejects.toMatchObject({ kind: "REJECTED" });
    pos.markUnavailable("ITEM", "sq:ITEM:SYNTH_ITEM_TARO");
    expect((await pos.fetchAvailability(conn)).unavailable).toEqual([{ kind: "ITEM", stableKey: "sq:ITEM:SYNTH_ITEM_TARO", until: null }]);
  });

  it("verifies webhooks signed with the test secret and rejects others", () => {
    const pos = new MockPosAdapter({ clock });
    const raw = new TextEncoder().encode(JSON.stringify({ event_id: "e1", type: "order.updated", created_at: "2026-12-21T17:59:30Z" }));
    expect(pos.verifyWebhook(raw, MockPosAdapter.signedHeaders(raw)).eventId).toBe("e1");
    expect(() => pos.verifyWebhook(raw, new Headers({ "x-square-hmacsha256-signature": "bad" }))).toThrow(expect.objectContaining({ kind: "BAD_SIGNATURE" }));
  });
});
