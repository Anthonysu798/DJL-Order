// EC-268: an order that is off must not be cooked (02 §10.9): its ticket is taken back at the till, once, never another order's; and
// when the till can't, staff, the restaurant's phone and its tablet all say "Cancel it in your POS too".
import { acceptOrder, cancelApproved, finishDisconnects, getBoard, inSystemTx, leavePos, markCanceledAtTill, processPosEvents, queueCancel, queueWithdrawals, recordPosWebhook, submitToPos, withdrawTicket, type BoardDeps, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";
import { linkTill, owner, till, type Till } from "./posLink.fixture.ts";

const BOBA = seedIds.bobaLab;
const me = owner("00000000-0000-7000-8000-000000000003", "00000000-0000-7000-8000-000000000100", [BOBA]);
const staff: MerchantActor = { userId: "00000000-0000-7000-8000-000000000004", merchantIds: me.merchantIds, roleFor: (id) => (id === BOBA ? "STAFF" : null) };
const stranger: MerchantActor = { userId: "00000000-0000-7000-8000-000000000012", merchantIds: [], roleFor: () => null };
let db: TestDb;
let h: Harness;
let t: Till;
let board: BoardDeps;
let conn: string;
let n = 8000;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  t = till(h.sys.pool, h.clock);
  board = { pool: h.deps.pool, clock: h.clock };
  h.handlers["pos.submit"] = (row) => submitToPos(t.work, row);
  h.handlers["pos.cancel"] = (row) => withdrawTicket(t.work, row);
  h.handlers["order.cancel_approved"] = (row) => cancelApproved(h.sys, row);
  await linkTill(t, me, BOBA, { taxes: false });
  conn = (await db.owner.query("SELECT id FROM pos_connections WHERE store_id = $1", [BOBA])).rows[0].id;
  await db.owner.query(
    `INSERT INTO external_mappings (pos_connection_id, entity, stable_key, external_id) VALUES ($1, 'ITEM', 'classic_milk_tea', 'VAR-TEA'), ($1, 'MODIFIER_OPTION', 'm', 'MOD-M'),
       ($1, 'MODIFIER_OPTION', 's70', 'MOD-S70'), ($1, 'MODIFIER_OPTION', 'regular', 'MOD-ICE')`, [conn]);
});
afterAll(async () => { await db.dispose(); });

const row = async (id: string) => (await db.owner.query("SELECT version, short_code, pos_status, fulfillment_status, payment_status FROM orders WHERE id = $1", [id])).rows[0];
async function placed() {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  return o.id as string;
}
const accept = async (id: string) => { await acceptOrder(board, staff, { orderId: id, expectedVersion: (await row(id)).version, prepMinutes: 15 }); await drain(h); };
const accepted = async () => { const id = await placed(); await accept(id); return id; };
const cancel = async (id: string, kind: "MERCHANT" | "ADMIN" | "CUSTOMER" = "MERCHANT") => { await inSystemTx(h.sys.pool, (tx) => queueCancel(tx, { orderId: id, why: "SUPPORT", by: { kind, id: null }, now: h.clock.now() })); await drain(h); };
const sweep = async () => { await queueWithdrawals(t.work); await drain(h); };
const later = async () => { for (let i = 0; i < 9; i++) { h.clock.advance(65_000); await sweep(); } };
const atTill = (id: string) => t.pos.statusOf(`pos:${id}`)?.state;
const asked = async (id: string) => { const x = t.pos.statusOf(`pos:${id}`)?.externalOrderId; return t.pos.cancelCalls.filter((c) => c === x).length; };
const events = async (id: string) => (await db.owner.query("SELECT type, data FROM order_events WHERE order_id = $1 AND type IN ('pos.withdrawn','pos.cancel_yourself','pos.cancel_done') ORDER BY id", [id])).rows;
const told = async (id: string) => ({
  text: (await db.owner.query("SELECT count(*)::int AS n FROM outbox WHERE aggregate_id = $1 AND payload->>'template' = 'pos.cancel_yourself' AND payload->>'channel' = 'SMS'", [id])).rows[0].n,
  staff: (await db.owner.query("SELECT details->>'why' AS why FROM order_exceptions WHERE order_id = $1 AND details->>'reason' = 'NOT_CANCELED_AT_TILL'", [id])).rows.map((r) => r.why),
  tablet: (await getBoard(board, staff, { storeId: BOBA, view: "live" })).cancel_at_till.some((o) => o.order_id === id),
});
const NOBODY = { text: 0, staff: [], tablet: false };

describe("the ticket goes with the order", () => {
  it.each(["CUSTOMER", "MERCHANT", "ADMIN"] as const)("canceled by %s: taken back once, nobody has to do anything", async (kind) => {
    const id = await accepted();
    const other = await accepted();
    await cancel(id, kind);
    expect((await row(id)).fulfillment_status).toBe("CANCELED");
    expect(atTill(id)).toBe("OPEN");
    await sweep();
    await later();
    expect(atTill(id)).toBe("CANCELED");
    expect(atTill(other)).toBe("OPEN");
    expect(await asked(id)).toBe(1);
    expect((await events(id)).map((e) => e.type)).toEqual(["pos.withdrawn"]);
    expect(await told(id)).toEqual(NOBODY);
  });

  it("the charge failed: the ticket is taken back too, and none is sent after that", async () => {
    const id = await placed();
    const pi = (await db.owner.query("SELECT payment_intent_id AS pi FROM payments WHERE order_id = $1", [id])).rows[0].pi;
    const submit = h.handlers["pos.submit"];
    h.handlers["pos.submit"] = async () => ({ kind: "RETRY", error: "not yet" });
    h.mock.store.transact((s) => { const i = s.intents[pi]; if (i) s.intents[pi] = { ...i, status: "canceled" }; });
    await accept(id);
    h.handlers["pos.submit"] = submit;
    expect((await row(id)).payment_status).toBe("CAPTURE_FAILED");
    h.clock.advance(65_000);
    await drain(h);
    expect(atTill(id)).toBeUndefined();
    expect((await row(id)).pos_status).toBe("PENDING");

    const sent = await accepted();
    await db.owner.query("UPDATE orders SET payment_status = 'CAPTURE_FAILED', version = version + 1 WHERE id = $1", [sent]);
    await sweep();
    expect(atTill(sent)).toBe("CANCELED");
  });

  it("canceled before the restaurant accepted, or after it was handed over: nothing to take back", async () => {
    const id = await placed();
    const before = t.pos.cancelCalls.length;
    await db.owner.query("UPDATE orders SET fulfillment_status = 'CANCELED', canceled_at = now(), version = version + 1 WHERE id = $1", [id]);
    const done = await accepted();
    await db.owner.query("UPDATE orders SET fulfillment_status = 'COMPLETED', version = version + 1 WHERE id = $1", [done]);
    await later();
    expect(t.pos.cancelCalls).toHaveLength(before);
    expect(await events(id)).toEqual([]);
    expect(atTill(done)).toBe("OPEN");
  });

  it("canceled while nobody knows whether the ticket arrived: found by our own key and taken back", async () => {
    const id = await placed();
    t.pos.failNext("TIMEOUT_AFTER_CREATE");
    await accept(id);
    expect((await row(id)).pos_status).toBe("UNKNOWN");
    await cancel(id);
    await later();
    expect(atTill(id)).toBe("CANCELED");
    expect((await events(id)).map((e) => [e.type, e.data.at])).toEqual([["pos.withdrawn", "TILL"]]);

    const never = await placed();
    t.pos.failNext("TIMEOUT_BEFORE_CREATE");
    await accept(never);
    await cancel(never);
    await later();
    expect(atTill(never)).toBeUndefined(); // and not sent again either
    expect((await events(never)).map((e) => [e.type, e.data.at])).toEqual([["pos.withdrawn", "NOT_THERE"]]);
  });
});

describe("no answer, or no", () => {
  it("no answer after it worked: looked at, not canceled a second time", async () => {
    const id = await accepted();
    t.pos.cancelFailures.push("TIMEOUT_AFTER");
    await cancel(id);
    await later();
    expect(await asked(id)).toBe(1);
    expect((await events(id)).map((e) => e.type)).toEqual(["pos.withdrawn"]);
    expect(await told(id)).toEqual(NOBODY);
  });

  it("the till refuses: staff, a text and the tablet, once; done on the tablet ends it there", async () => {
    const id = await accepted();
    t.pos.cancelFailures.push("REFUSED");
    await cancel(id);
    await later();
    expect(await asked(id)).toBe(1);
    expect(await told(id)).toEqual({ text: 1, staff: ["REFUSED"], tablet: true });
    await expect(markCanceledAtTill(board, stranger, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await markCanceledAtTill(board, staff, id);
    await markCanceledAtTill(board, staff, id);
    expect((await events(id)).map((e) => e.type)).toEqual(["pos.cancel_yourself", "pos.cancel_done"]);
    expect((await told(id)).tablet).toBe(false);
    await expect(markCanceledAtTill(board, staff, await accepted())).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  });

  it("the food was already made there: people decide", async () => {
    const id = await accepted();
    t.pos.moveTicket(`pos:${id}`, "COMPLETED");
    await cancel(id);
    await sweep();
    expect(await asked(id)).toBe(0);
    expect((await told(id)).staff).toEqual(["TOO_LATE"]);
  });

  it("the till is down for minutes: the restaurant is told within about two", async () => {
    const id = await accepted();
    t.pos.down = true;
    await cancel(id);
    for (let i = 0; i < 8; i++) { h.clock.advance(17_000); await sweep(); }
    h.clock.advance(65_000); await sweep();
    t.pos.down = false;
    expect(await told(id)).toEqual({ text: 1, staff: ["NO_ANSWER"], tablet: true });
  });

  it("a worker that died in the middle is picked up again", async () => {
    const id = await accepted();
    await cancel(id);
    await queueWithdrawals(t.work);
    await db.owner.query("UPDATE outbox SET status = 'UNKNOWN', attempts = 1 WHERE effect_key = $1", [`pos-cancel:${id}`]);
    await sweep();
    expect(atTill(id)).toBe("CANCELED");
  });

  it("a ticket id that isn't this order's is never canceled", async () => {
    const id = await accepted();
    const other = await accepted();
    await db.owner.query("ALTER TABLE order_events DISABLE TRIGGER USER");
    await db.owner.query("UPDATE order_events SET data = $2 WHERE order_id = $1 AND type = 'pos.submitted'", [id, JSON.stringify({ external_order_id: t.pos.statusOf(`pos:${other}`)?.externalOrderId })]);
    await db.owner.query("ALTER TABLE order_events ENABLE TRIGGER USER");
    await cancel(id);
    await sweep();
    expect(atTill(other)).toBe("OPEN");
    expect((await told(id)).staff).toEqual(["NOT_OURS"]);
  });
});

it("the kitchen canceled it at its own till: the order stays, staff get a case and the restaurant a text", async () => {
  const id = await accepted();
  const external = t.pos.moveTicket(`pos:${id}`, "CANCELED");
  await recordPosWebhook(h.deps.pool, { provider: "square", eventId: "ev-kitchen-no", type: "order.fulfillment.updated", account: "SYNTH_MERCHANT", objectId: external, livemode: false, rawBody: new Uint8Array([1]) }, h.clock.now());
  await processPosEvents(t.work);
  expect(await row(id)).toMatchObject({ pos_status: "FAILED", fulfillment_status: "ACCEPTED", payment_status: "CAPTURED" });
  expect((await db.owner.query("SELECT payload->>'template' AS t FROM outbox WHERE effect_key = $1", [`pos-failed:${id}`])).rows).toEqual([{ t: "pos.ticket_canceled" }]);
});

it("leaving the till waits for a ticket that is being taken back; after that the restaurant is told", async () => {
  const [id, late] = [await accepted(), await accepted()];
  await cancel(id);
  await queueWithdrawals(t.work);
  await leavePos(t.link, me, BOBA, h.clock.now());
  await finishDisconnects(t.work);
  expect((await db.owner.query("SELECT status FROM pos_connections WHERE id = $1", [conn])).rows[0].status).not.toBe("REVOKED");
  await drain(h);
  expect(atTill(id)).toBe("CANCELED");
  await finishDisconnects(t.work);
  expect((await db.owner.query("SELECT status FROM pos_connections WHERE id = $1", [conn])).rows[0].status).toBe("REVOKED");
  await cancel(late);
  await sweep();
  expect((await told(late)).staff).toEqual(["NOT_CONNECTED"]);
});
