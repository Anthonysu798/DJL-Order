// After-commit effects of the order board: customer/merchant notifications (08 §6) and POS submit (02 §10, W4.4).
import { MemoryNotifier, MockPosAdapter, NotifyProviderError, type OutboundMessage } from "@maple/adapters";
import {
  acceptOrder, markReady, sendCustomerNotification, sendMerchantNotification, submitToPos, type BoardDeps, type MerchantActor, type NotifyDeps, type PosDeps,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const staff: MerchantActor = {
  userId: "00000000-0000-7000-8000-000000000004", merchantIds: ["00000000-0000-7000-8000-000000000100"],
  roleFor: (id) => (id === seedIds.bobaLab ? "STAFF" : null),
};
const CONN = "00000000-0000-7000-8000-00000000f001";

let db: TestDb;
let h: Harness;
let board: BoardDeps;
let sender: MemoryNotifier;
let pos: MockPosAdapter;
let n = 300;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  board = { pool: h.deps.pool, clock: h.clock };
  sender = new MemoryNotifier();
  pos = new MockPosAdapter({ clock: h.clock });
  const notify: NotifyDeps = {
    pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.deps.piiKey, tokenPepper: h.deps.tokenPepper, sender, webOrigin: "https://www.maple.test",
    render: (_who, template, locale, channel, vars) => ({ subject: channel === "EMAIL" ? `${template}` : null, body: `[${locale}] ${template} ${vars["code"]} ${vars["track_url"]}` }),
  };
  const posDeps: PosDeps = { pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), posAdapter: (p) => (p === "MOCK" ? pos : null), posToken: async () => "mock-token" };
  h.handlers["notify.send"] = (row) => sendCustomerNotification(notify, row);
  h.handlers["merchant.notify"] = (row) => sendMerchantNotification(notify, row);
  h.handlers["pos.submit"] = (row) => submitToPos(posDeps, row);
  await db.owner.query(
    `INSERT INTO pos_connections (id, store_id, provider, external_merchant_id, external_location_id, credentials_secret_ref, scopes, capabilities, status)
     VALUES ($1, $2, 'MOCK', 'mock-merchant', 'mock-location', 'secret://mock', '{}', '{WRITE_ORDER}', 'ACTIVE')`, [CONN, seedIds.bobaLab]);
});
afterAll(async () => { await db.dispose(); });

async function placed() {
  const checkout = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(checkout.clientSecret, "authorize"));
  const o = await orderFor(db.owner, checkout.checkoutId);
  if (!o) throw new Error("no order");
  const v = (await db.owner.query("SELECT version, short_code FROM orders WHERE id = $1", [o.id])).rows[0];
  return { id: o.id as string, version: v.version as number, code: v.short_code as string };
}

const mapAll = async () => {
  await db.owner.query(
    `INSERT INTO external_mappings (pos_connection_id, entity, stable_key, external_id) VALUES
       ($1, 'ITEM', 'classic_milk_tea', 'VAR-TEA-M'), ($1, 'MODIFIER_OPTION', 'm', 'MOD-M'), ($1, 'MODIFIER_OPTION', 's70', 'MOD-S70'),
       ($1, 'MODIFIER_OPTION', 'regular', 'MOD-ICE') ON CONFLICT DO NOTHING`, [CONN]);
};

describe("notifications (08 §6)", () => {
  it("the receipt and the ready message reach the customer once each, by email and by text; no PII is stored", async () => {
    const o = await placed();
    await drain(h);
    const card = await acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
    await markReady(board, staff, { orderId: o.id, expectedVersion: card.version });
    await drain(h);
    await drain(h);
    const mine = sender.sent.filter((m) => m.body.includes(o.code));
    expect(mine.map((m) => `${m.channel}:${m.body.split(" ")[1]}`).sort()).toEqual(
      ["EMAIL:order.accepted", "EMAIL:order.placed", "EMAIL:order.ready", "SMS:order.placed", "SMS:order.ready"]);
    expect(mine.find((m) => m.channel === "SMS")?.to).toBe("+14165550199");
    const rows = (await db.owner.query("SELECT * FROM notifications WHERE order_id = $1", [o.id])).rows;
    expect(JSON.stringify(rows)).not.toMatch(/example\.test|4165550199/);
    expect(rows.filter((r) => r.recipient_kind === "STORE" && r.template === "order.new")).toHaveLength(1);
  });

  it("a number the provider rejects is recorded FAILED and never retried; email still goes", async () => {
    const original = sender.send.bind(sender);
    const spy = vi.spyOn(sender, "send").mockImplementation(async (m: OutboundMessage) => {
      if (m.channel === "SMS") throw new NotifyProviderError("REJECTED", "twilio", "21610");
      return original(m);
    });
    try {
      const o = await placed();
      await drain(h);
      const card = await acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
      await markReady(board, staff, { orderId: o.id, expectedVersion: card.version });
      await drain(h);
      await drain(h);
      const smsAttempts = spy.mock.calls.filter(([m]) => m.channel === "SMS" && m.body.includes(o.code) && m.body.includes("order.ready"));
      expect(smsAttempts).toHaveLength(1);
      const rows = (await db.owner.query("SELECT channel, template, status FROM notifications WHERE order_id = $1 AND template = 'order.ready'", [o.id])).rows;
      expect(rows.map((r) => `${r.channel}:${r.status}`).sort()).toEqual(["EMAIL:SENT", "SMS:FAILED"]);
      const outbox = (await db.owner.query("SELECT status FROM outbox WHERE aggregate_id = $1 AND topic = 'notify.send'", [o.id])).rows;
      expect(outbox.every((r) => r.status === "DONE")).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it("an SMS whose outcome is unknown is resent once at most, then FAILED — two copies, never eight (review M3)", async () => {
    const original = sender.send.bind(sender);
    const spy = vi.spyOn(sender, "send").mockImplementation(async (m: OutboundMessage) => {
      if (m.channel === "SMS") throw new NotifyProviderError("UNKNOWN", "twilio", "network");
      return original(m);
    });
    try {
      const o = await placed();
      await drain(h);
      const card = await acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
      await markReady(board, staff, { orderId: o.id, expectedVersion: card.version });
      for (let i = 0; i < 6; i++) { h.clock.advance(10 * 60_000); await drain(h); }
      expect(spy.mock.calls.filter(([m]) => m.channel === "SMS" && m.body.includes(o.code) && m.body.includes("order.ready"))).toHaveLength(2);
      expect(spy.mock.calls.filter(([m]) => m.channel === "EMAIL" && m.body.includes(o.code) && m.body.includes("order.ready"))).toHaveLength(1);
      const rows = (await db.owner.query("SELECT channel, status FROM notifications WHERE order_id = $1 AND template = 'order.ready'", [o.id])).rows;
      expect(rows.map((r) => `${r.channel}:${r.status}`).sort()).toEqual(["EMAIL:SENT", "SMS:FAILED"]);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("POS submit (W4.4)", () => {
  it("unmapped items fail closed to the tablet with a POS_FAILED exception", async () => {
    const o = await placed();
    await db.owner.query("UPDATE orders SET pos_connection_id = $2, version = version + 1 WHERE id = $1", [o.id, CONN]);
    await acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version + 1, prepMinutes: 15 });
    await drain(h);
    expect((await db.owner.query("SELECT pos_status FROM orders WHERE id = $1", [o.id])).rows[0].pos_status).toBe("FAILED");
    expect((await db.owner.query("SELECT count(*)::int AS n FROM order_exceptions WHERE order_id = $1 AND type = 'POS_FAILED'", [o.id])).rows[0].n).toBe(1);
  });

  it("a timeout after create is UNKNOWN, then resolved by lookup with the same key: one kitchen ticket", async () => {
    await mapAll();
    const o = await placed();
    await db.owner.query("UPDATE orders SET pos_connection_id = $2, version = version + 1 WHERE id = $1", [o.id, CONN]);
    pos.failNext("TIMEOUT_AFTER_CREATE");
    const before = pos.createdOrderCount;
    await acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version + 1, prepMinutes: 15 });
    await drain(h);
    h.clock.advance(60_000);
    await drain(h);
    expect((await db.owner.query("SELECT pos_status FROM orders WHERE id = $1", [o.id])).rows[0].pos_status).toBe("SUBMITTED");
    expect(pos.createdOrderCount - before).toBe(1);
    const calls = pos.submitCalls.filter((c) => c.shortCode === o.code);
    expect(calls.map((c) => c.outcome)).toEqual(["TIMEOUT_AFTER_CREATE"]);
  });
});
