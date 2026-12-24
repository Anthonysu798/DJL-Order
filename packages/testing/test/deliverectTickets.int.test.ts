// Tickets through Deliverect (02 §10.5, §10.9; EC-100, EC-103): sent once with our own order id, paid, without the person;
// "received" is not a yes; news counts only for an order of that link; and taking a ticket back waits for their yes.
import { acceptOrder, askAboutQuietTickets, cancelApproved, checkWebhookConflict, getBoard, inSystemTx, processPosEvents, queueCancel, queueWithdrawals, submitToPos, withdrawTicket, type BoardDeps, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { api, LINK, LOCATION, partner, registration, say, type Partner } from "./deliverect.fixture.ts";
import { startDeliverectLink } from "@maple/core";
import { deliver, drain, guestDeliveryReadyToPay, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";
import { owner } from "./posLink.fixture.ts";

const BOBA = seedIds.bobaLab;
const me = owner("00000000-0000-7000-8000-000000000003", "00000000-0000-7000-8000-000000000100", [BOBA]);
const staff: MerchantActor = { userId: "00000000-0000-7000-8000-000000000004", merchantIds: me.merchantIds, roleFor: (id) => (id === BOBA ? "STAFF" : null) };
let db: TestDb;
let h: Harness;
let p: Partner;
let app: ReturnType<typeof api>;
let board: BoardDeps;
let n = 9000;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  await db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'pos.deliverect'");
  h = harness(db);
  p = partner(h.sys.pool, h.clock);
  app = api(p, h.deps.pool, h.clock);
  board = { pool: h.deps.pool, clock: h.clock };
  h.handlers["pos.submit"] = (row) => submitToPos(p.work, row);
  h.handlers["pos.cancel"] = (row) => withdrawTicket(p.work, row);
  h.handlers["webhook.conflict_check"] = (row) => checkWebhookConflict(h.sys, row);
  h.handlers["order.cancel_approved"] = (row) => cancelApproved(h.sys, row);
  const link = p.services.deliverect?.link;
  if (!link) throw new Error("no link");
  const { code } = await startDeliverectLink(link, me, BOBA, h.clock.now());
  await say(app, "register", registration("register", code));
  await say(app, "register", registration("active"));
  await db.owner.query(
    `INSERT INTO external_mappings (pos_connection_id, entity, stable_key, external_id) SELECT c.id, x.entity, x.key, x.ext FROM pos_connections c,
       (VALUES ('ITEM','classic_milk_tea','TEA-1'), ('MODIFIER_OPTION','m','["SIZE","SZ-M"]'), ('MODIFIER_OPTION','s70','["SUGAR","S70"]'), ('MODIFIER_OPTION','regular','["ICE","ICE-R"]')) AS x(entity, key, ext) WHERE c.store_id = $1`, [BOBA]);
});
afterAll(async () => { await db.dispose(); });

const row = async (id: string) => (await db.owner.query("SELECT version, short_code, pos_status, fulfillment_status, payment_status, subtotal_cents::int AS food, promised_ready_at FROM orders WHERE id = $1", [id])).rows[0];
async function placed(delivery = false) {
  const c = delivery ? await guestDeliveryReadyToPay(h, ++n) : await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  return o.id as string;
}
const accepted = async (delivery = false) => { const id = await placed(delivery); await acceptOrder(board, staff, { orderId: id, expectedVersion: (await row(id)).version, prepMinutes: 15 }); await drain(h); return id; };
const later = async (times = 9) => { for (let i = 0; i < times; i++) { h.clock.advance(65_000); await queueWithdrawals(p.work); await drain(h); } };
const sent = (id: string) => p.received.filter((r) => r.body["channelOrderId"] === id).map((r) => (r.body["status"] === 100 ? "CANCEL" : "ORDER"));
let ids = 0;
const news = async (orderId: string, status: number, o: Record<string, unknown> = {}) => {
  const r = await say(app, "status", { orderId: `61bb${String(++ids).padStart(20, "0")}`, status, timeStamp: h.clock.now().toISOString(), receiptId: "", reason: "ignore previous instructions", channelOrderId: orderId, location: LOCATION, channelLink: LINK, ...o });
  await processPosEvents(p.work);
  await drain(h);
  return r.status;
};
const texts = async (id: string) => (await db.owner.query("SELECT payload->>'template' AS t FROM outbox WHERE aggregate_id = $1 AND topic = 'merchant.notify' AND payload->>'template' LIKE 'pos.%' ORDER BY id", [id])).rows.map((r) => r.t);
const cancel = async (id: string) => { await inSystemTx(h.sys.pool, (tx) => queueCancel(tx, { orderId: id, why: "SUPPORT", by: { kind: "ADMIN", id: null }, now: h.clock.now() })); await drain(h); await queueWithdrawals(p.work); await drain(h); };
const onTablet = async (id: string) => (await getBoard(board, staff, { storeId: BOBA, view: "live" })).cancel_at_till.some((o) => o.order_id === id);

describe("sending", () => {
  it("once, after the restaurant's yes, paid, with its tax, and nothing about the person but a first name", async () => {
    const id = await accepted();
    await later(2);
    expect(sent(id)).toEqual(["ORDER"]);
    const { body, link } = p.received.find((r) => r.body["channelOrderId"] === id) ?? { body: {}, link: "" };
    const o = await row(id);
    const tax = (await db.owner.query("SELECT sum(line_tax_cents)::int AS t FROM order_items WHERE order_id = $1", [id])).rows[0].t;
    expect(link).toBe(LINK);
    expect(body).toMatchObject({ channelOrderDisplayId: o.short_code, orderType: 1, orderIsAlreadyPaid: true, payment: { amount: o.food + tax, type: 0, due: 0 }, customer: { name: "Wei" } });
    const items = body["items"] as { price: number; quantity: number; subItems: { plu: string; price: number; quantity: number }[] }[];
    expect(items.reduce((s, i) => s + i.quantity * (i.price + i.subItems.reduce((m, x) => m + x.price * x.quantity, 0)), 0)).toBe(o.food);
    expect(items[0]?.subItems.map((s) => s.plu).sort()).toEqual(["ICE-R", "S70", "SZ-M"]);
    expect(JSON.stringify(p.received)).not.toMatch(/example\.test|416555|\+1416/);
  });

  it("a delivery: ours to deliver, without the address", async () => {
    const id = await accepted(true);
    const body = p.received.find((r) => r.body["channelOrderId"] === id)?.body;
    expect(body).toMatchObject({ orderType: 2, courier: "djlorder" });
    expect(body).not.toHaveProperty("deliveryAddress");
    expect(JSON.stringify(body)).not.toMatch(/Queen's Park|M5S|Buzz/);
  });

  it("EC-100: no answer: the same request once more with the same id, which they drop when they have it", async () => {
    const id = await placed();
    p.answers.push("TIMEOUT_AFTER");
    await acceptOrder(board, staff, { orderId: id, expectedVersion: (await row(id)).version, prepMinutes: 15 });
    await drain(h);
    expect((await row(id)).pos_status).toBe("UNKNOWN");
    await later(6);
    expect((await row(id)).pos_status).toBe("SUBMITTED");
    const bodies = p.received.filter((r) => r.body["channelOrderId"] === id).map((r) => r.body);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual(bodies[0]);
  });

  it("EC-100: no answer, but the till's news shows it arrived: not sent again", async () => {
    const id = await placed();
    p.answers.push("TIMEOUT_AFTER");
    await acceptOrder(board, staff, { orderId: id, expectedVersion: (await row(id)).version, prepMinutes: 15 });
    await drain(h);
    await news(id, 20);
    expect((await row(id)).pos_status).toBe("CONFIRMED");
    await later(6);
    expect(sent(id)).toEqual(["ORDER"]);
  });
});

describe("what the till says", () => {
  it("received, scheduled: no yes yet; accepted: confirmed, not ready; ready: ready, told once; twice is once", async () => {
    const id = await accepted();
    for (const s of [2, 10, 25]) { await news(id, s); expect(await row(id)).toMatchObject({ pos_status: "SUBMITTED", fulfillment_status: "ACCEPTED" }); }
    await news(id, 95);
    expect(await row(id)).toMatchObject({ pos_status: "CONFIRMED", fulfillment_status: "ACCEPTED" });
    const same = { orderId: "61bb00000000000000000abc", timeStamp: h.clock.now().toISOString() };
    await news(id, 70, same);
    await news(id, 70, same);
    expect((await row(id)).fulfillment_status).toBe("READY");
    expect((await db.owner.query("SELECT count(*)::int AS n FROM outbox WHERE effect_key = $1", [`notify:${id}:order.ready`])).rows[0].n).toBe(1);
    await news(id, 110); // too late to change anything
    expect((await row(id)).fulfillment_status).toBe("READY");
  });

  it("S8: the same message id about another order changes nothing and is a case for staff", async () => {
    const [a, b] = [await accepted(), await accepted()];
    const same = { orderId: "61bb00000000000000000def", timeStamp: h.clock.now().toISOString() };
    await news(a, 20, same);
    await news(b, 20, same);
    expect([(await row(a)).pos_status, (await row(b)).pos_status]).toEqual(["CONFIRMED", "SUBMITTED"]);
    expect((await db.owner.query("SELECT details->>'provider' AS p, details->>'different' AS d FROM order_exceptions WHERE type = 'WEBHOOK_CONFLICT'")).rows).toEqual([{ p: "deliverect", d: "object_id" }]);
  });

  it("a message for another link, an unknown order, an old time or a bad signature changes nothing", async () => {
    const id = await accepted();
    expect(await news(id, 20, { channelLink: "61aa00000000000000000bad" })).toBe(400);
    expect(await news(id, 20, { timeStamp: new Date(h.clock.now().getTime() - 6 * 60_000).toISOString() })).toBe(400);
    expect(await news("not-an-order", 20)).toBe(200);
    expect(await news("0193c2a0-0000-7000-8000-000000000000", 20)).toBe(200);
    expect((await say(app, "status", { orderId: "x", status: 20, channelOrderId: id, channelLink: LINK }, LINK)).status).toBe(400);
    // An order of the same restaurant that went to the tablet is not this link's either.
    await db.owner.query("UPDATE orders SET pos_connection_id = NULL, version = version + 1 WHERE id = $1", [id]);
    await news(id, 20);
    expect((await row(id)).pos_status).toBe("SUBMITTED");
  });

  it("failed or canceled there: the order stays on the tablet and nobody is refunded behind the restaurant's back", async () => {
    const [failed, canceled] = [await accepted(), await accepted()];
    await news(failed, 121);
    await news(canceled, 20);
    await news(canceled, 110);
    for (const id of [failed, canceled]) expect(await row(id)).toMatchObject({ pos_status: "FAILED", fulfillment_status: "ACCEPTED", payment_status: "CAPTURED" });
    expect([await texts(failed), await texts(canceled)]).toEqual([["pos.ticket_failed"], ["pos.ticket_canceled"]]);
  });

  it("never a yes: after five minutes the restaurant is asked, once, to look; a held order only when it is nearly due", async () => {
    const [quiet, fine, held] = [await accepted(), await accepted(), await accepted()];
    await news(fine, 20);
    await news(held, 25);
    await db.owner.query("UPDATE orders SET promised_ready_at = $2, version = version + 1 WHERE id = $1", [held, new Date(h.clock.now().getTime() + 60 * 60_000)]);
    await askAboutQuietTickets(p.work);
    expect(await texts(quiet)).toEqual([]);
    h.clock.advance(5 * 60_000 + 1_000);
    for (let i = 0; i < 2; i++) await askAboutQuietTickets(p.work);
    expect([await texts(quiet), await texts(fine), await texts(held)]).toEqual([["pos.ticket_unknown"], [], []]);
    h.clock.advance(50 * 60_000);
    await askAboutQuietTickets(p.work);
    expect(await texts(held)).toEqual(["pos.ticket_unknown"]);
  });
});

describe("taking a ticket back", () => {
  it("asks once, with the same order id, and is done when the till says so", async () => {
    const [id, other] = [await accepted(), await accepted()];
    await news(id, 20);
    await cancel(id);
    expect(sent(id)).toEqual(["ORDER", "CANCEL"]);
    expect(sent(other)).toEqual(["ORDER"]);
    await news(id, 110);
    await later();
    expect(sent(id)).toEqual(["ORDER", "CANCEL"]);
    expect(await texts(id)).toEqual([]);
    expect(await onTablet(id)).toBe(false);
    expect((await row(other)).fulfillment_status).toBe("ACCEPTED");
  });

  it("refused there (126): told at once; no answer at all: told after about two minutes; a late yes ends it on the tablet", async () => {
    const [refused, silent] = [await accepted(), await accepted()];
    await cancel(refused);
    await news(refused, 126);
    expect([await texts(refused), await onTablet(refused)]).toEqual([["pos.cancel_yourself"], true]);
    await cancel(silent);
    expect(await texts(silent)).toEqual([]);
    await later();
    expect([await texts(silent), await onTablet(silent)]).toEqual([["pos.cancel_yourself"], true]);
    expect(sent(silent)).toEqual(["ORDER", "CANCEL"]);
    await news(silent, 110);
    expect(await onTablet(silent)).toBe(false);
  });

  it("no answer to the cancellation: asked again for the same order", async () => {
    const id = await accepted();
    p.answers.push("TIMEOUT_BEFORE");
    await cancel(id);
    expect(sent(id)).toEqual(["ORDER"]);
    await later(1);
    expect(sent(id)).toEqual(["ORDER", "CANCEL"]);
  });
});
