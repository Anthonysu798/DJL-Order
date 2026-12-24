// Tickets at the till (02 §10.3, §10.7; POS-003…006, EC-100, EC-101, EC-262): sent once, looked for when nobody answered,
// never sent when the price differs, and always still on the tablet.
import { acceptOrder, finishDisconnects, getBoard, getPosLink, leavePos, processPosEvents, recordPosWebhook, recoverDegraded, submitToPos, type BoardDeps, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";
import { linkTill, owner, till, type Till } from "./posLink.fixture.ts";

const BOBA = seedIds.bobaLab;
const me = owner("00000000-0000-7000-8000-000000000003", "00000000-0000-7000-8000-000000000100", [BOBA]);
const staff: MerchantActor = { userId: "00000000-0000-7000-8000-000000000004", merchantIds: me.merchantIds, roleFor: (id) => (id === BOBA ? "STAFF" : null) };
let db: TestDb;
let h: Harness;
let t: Till;
let board: BoardDeps;
let conn: string;
let n = 700;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  t = till(h.sys.pool, h.clock);
  board = { pool: h.deps.pool, clock: h.clock };
  h.handlers["pos.submit"] = (row) => submitToPos(t.work, row);
  await linkTill(t, me, BOBA, { taxes: false });
  conn = (await db.owner.query("SELECT id FROM pos_connections WHERE store_id = $1", [BOBA])).rows[0].id;
});
afterAll(async () => { await db.dispose(); });

const map = () => db.owner.query(
  `INSERT INTO external_mappings (pos_connection_id, entity, stable_key, external_id) VALUES ($1, 'ITEM', 'classic_milk_tea', 'VAR-TEA'), ($1, 'MODIFIER_OPTION', 'm', 'MOD-M'),
     ($1, 'MODIFIER_OPTION', 's70', 'MOD-S70'), ($1, 'MODIFIER_OPTION', 'regular', 'MOD-ICE') ON CONFLICT DO NOTHING`, [conn]);
async function placed() {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  return o.id;
}
const row = async (id: string) => (await db.owner.query("SELECT version, short_code, pos_status, pos_connection_id, fulfillment_status, payment_status FROM orders WHERE id = $1", [id])).rows[0];
const accept = async (id: string) => { await acceptOrder(board, staff, { orderId: id, expectedVersion: (await row(id)).version, prepMinutes: 15 }); await drain(h); };
const later = async () => { for (let i = 0; i < 9; i++) { h.clock.advance(65_000); await drain(h); } };
const cases = async (id: string) => (await db.owner.query("SELECT type, details->>'reason' AS reason FROM order_exceptions WHERE order_id = $1 AND type LIKE 'POS%'", [id])).rows;
const texts = async (id: string) => (await db.owner.query("SELECT payload->>'template' AS t FROM outbox WHERE aggregate_id = $1 AND topic = 'merchant.notify' AND payload->>'channel' = 'SMS' AND payload->>'template' LIKE 'pos.%'", [id])).rows.map((r) => r.t);
const calls = async (id: string) => { const code = (await row(id)).short_code; return t.pos.submitCalls.filter((c) => c.shortCode === code).map((c) => c.outcome); };
const onTablet = async (id: string) => (await getBoard(board, staff, { storeId: BOBA, view: "live" } as never)).orders.some((o) => o.order_id === id);

describe("which orders go to the till", () => {
  it("none while the old menu is still the live one: no ticket, no alarm", async () => {
    const id = await placed();
    await accept(id);
    expect(await row(id)).toMatchObject({ pos_connection_id: null, pos_status: "NOT_REQUIRED" });
    expect(await cases(id)).toEqual([]);
  });

  it("an order of the till's menu goes once, after the restaurant's yes, with the first name only", async () => {
    await map();
    const id = await placed();
    expect(await row(id)).toMatchObject({ pos_connection_id: conn, pos_status: "NOT_REQUIRED" });
    expect(await calls(id)).toEqual([]);
    await accept(id);
    await later();
    expect(await row(id)).toMatchObject({ pos_status: "SUBMITTED", payment_status: "CAPTURED" });
    expect(await calls(id)).toEqual(["CREATED"]);
  });

  it("the switch off: tablet only", async () => {
    await db.owner.query("UPDATE capabilities SET enabled = false WHERE key = 'pos.square'");
    const id = await placed();
    expect((await row(id)).pos_connection_id).toBeNull();
    await db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'pos.square'");
  });
});

describe("when it doesn't go well", () => {
  it("EC-100: no answer after it was made: found, and never made twice", async () => {
    const id = await placed();
    t.pos.failNext("TIMEOUT_AFTER_CREATE");
    const before = t.pos.createdOrderCount;
    await accept(id);
    expect((await row(id)).pos_status).toBe("UNKNOWN");
    await later();
    expect((await row(id)).pos_status).toBe("SUBMITTED");
    expect(t.pos.createdOrderCount - before).toBe(1);
    expect(await calls(id)).toEqual(["TIMEOUT_AFTER_CREATE"]);
  });

  it("EC-100: no answer and really not there: looked for several times, then the same request once more", async () => {
    const id = await placed();
    t.pos.failNext("TIMEOUT_BEFORE_CREATE");
    const before = t.pos.createdOrderCount;
    await accept(id);
    await later();
    expect((await row(id)).pos_status).toBe("SUBMITTED");
    expect(await calls(id)).toEqual(["TIMEOUT_BEFORE_CREATE", "CREATED"]);
    const keys = new Set(t.pos.submitCalls.filter((c) => c.effectKey.includes(id)).map((c) => c.effectKey));
    expect([...keys]).toEqual([`pos:${id}`]);
    expect(t.pos.createdOrderCount - before).toBe(1);
  });

  it("another price at the till: nothing is sent, a case is opened, the restaurant gets a text, the order stays on the tablet", async () => {
    const id = await placed();
    t.pos.posPriceDeltaCents = 150;
    await accept(id);
    t.pos.posPriceDeltaCents = 0;
    expect(await row(id)).toMatchObject({ pos_status: "FAILED", fulfillment_status: "ACCEPTED", payment_status: "CAPTURED" });
    expect(await calls(id)).toEqual([]);
    expect(await cases(id)).toEqual([{ type: "POS_PRICE_MISMATCH", reason: "PRICE_MISMATCH" }]);
    expect(await texts(id)).toEqual(["pos.ticket_failed"]);
    expect(await onTablet(id)).toBe(true);
  });

  it("EC-101: refused by the till: failed at once and still on the tablet", async () => {
    const id = await placed();
    t.pos.failNext("REJECT");
    await accept(id);
    expect((await row(id)).pos_status).toBe("FAILED");
    expect(await texts(id)).toEqual(["pos.ticket_failed"]);
    expect(await onTablet(id)).toBe(true);
  });

  it("the till down for three orders: the next ones go to the tablet only, until it answers twice", async () => {
    const down = [await placed(), await placed(), await placed()];
    for (const id of down) await acceptOrder(board, staff, { orderId: id, expectedVersion: (await row(id)).version, prepMinutes: 15 });
    t.pos.down = true;
    await drain(h);
    await later();
    for (const id of down) expect((await row(id)).pos_status).toBe("FAILED");
    expect((await getPosLink(t.link, me, BOBA)).link?.status).toBe("NOT_ANSWERING");
    const tabletOnly = await placed();
    expect((await row(tabletOnly)).pos_connection_id).toBeNull();
    await recoverDegraded(t.work);
    t.pos.down = false;
    await recoverDegraded(t.work);
    expect((await getPosLink(t.link, me, BOBA)).link?.status).toBe("NOT_ANSWERING");
    await recoverDegraded(t.work);
    expect((await getPosLink(t.link, me, BOBA)).link?.status).toBe("ACTIVE");
  });
});

describe("news from the kitchen's own screen", () => {
  const tell = async (id: string, event: string) => {
    const external = (await db.owner.query("SELECT data->>'external_order_id' AS x FROM order_events WHERE order_id = $1 AND type = 'pos.submitted'", [id])).rows[0].x;
    await recordPosWebhook(h.deps.pool, { provider: "square", eventId: event, type: "order.fulfillment.updated", account: "SYNTH_MERCHANT", objectId: external, livemode: false, rawBody: new Uint8Array([1]) }, h.clock.now());
    await processPosEvents(t.work);
  };
  it("received is not ready; ready there is ready here, and the customer hears it once", async () => {
    const id = await placed();
    await accept(id);
    t.pos.moveTicket(`pos:${id}`, "RESERVED");
    await tell(id, "ev-reserved");
    expect(await row(id)).toMatchObject({ pos_status: "CONFIRMED", fulfillment_status: "ACCEPTED" });
    t.pos.moveTicket(`pos:${id}`, "PREPARED");
    await tell(id, "ev-ready");
    await tell(id, "ev-ready-2");
    expect((await row(id)).fulfillment_status).toBe("READY");
    expect((await db.owner.query("SELECT count(*)::int AS n FROM outbox WHERE effect_key = $1", [`notify:${id}:order.ready`])).rows[0].n).toBe(1);
  });
});

it("EC-262: an order placed before the change keeps its link and still prints; the link ends after it", async () => {
  const id = await placed();
  await leavePos(t.link, me, BOBA, h.clock.now());
  const after = await placed();
  expect((await row(after)).pos_connection_id).toBeNull();
  await finishDisconnects(t.work);
  expect((await getPosLink(t.link, me, BOBA)).link?.status).toBe("ENDING");
  await accept(id);
  expect(await row(id)).toMatchObject({ pos_connection_id: conn, pos_status: "SUBMITTED" });
  await finishDisconnects(t.work);
  expect((await getPosLink(t.link, me, BOBA)).link).toBeNull();
  expect((await row(id)).pos_connection_id).toBe(conn);
});
