// Order board (specs/08 §4, §10; 04 §6; ADR-007) on real Postgres + RLS and the mock payments adapter.
import {
  acceptOrder, acceptWithChanges, endPauses, pauseStore, resumeStore, adjustPrep, answerCancelRequest, cancelApproved, cancelOrder, getBoard, handoverOverride, markPreparing, markReady,
  previewChanges, rejectOrder, storeEventsSince, verifyPickup, type BoardDeps, type MerchantActor,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness, type PaidCheckout } from "./paymentsFlow.fixture.ts";

const CHATIME = "00000000-0000-7000-8000-000000000100";
const actorAs = (userId: string, role: "OWNER" | "MANAGER" | "STAFF"): MerchantActor =>
  ({ userId, merchantIds: [CHATIME], roleFor: (id) => (id === seedIds.bobaLab ? role : null) });
const staff = actorAs("00000000-0000-7000-8000-000000000004", "STAFF");
const manager = actorAs("00000000-0000-7000-8000-000000000008", "MANAGER");
const stranger: MerchantActor = { userId: "00000000-0000-7000-8000-000000000001", merchantIds: [], roleFor: () => null };

let db: TestDb;
let h: Harness;
let board: BoardDeps;
let n = 100;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  h.handlers["order.cancel_approved"] = (row) => cancelApproved(h.sys, row);
  board = { pool: h.deps.pool, clock: h.clock };
});
afterAll(async () => { await db.dispose(); });

async function placed(): Promise<{ id: string; version: number; checkout: PaidCheckout }> {
  const checkout = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(checkout.clientSecret, "authorize"));
  const o = await orderFor(db.owner, checkout.checkoutId);
  if (!o) throw new Error("no order");
  const v = await db.owner.query("SELECT version FROM orders WHERE id = $1", [o.id]);
  return { id: o.id, version: v.rows[0].version, checkout };
}

type Coded = { code?: string; details?: Record<string, unknown> };
const codeOf = async (p: Promise<unknown>) => p.then(() => "none", (e: unknown) => (e as Coded).code ?? String(e));
const row = async (id: string) => (await db.owner.query(
  `SELECT o.*, p.status AS pay, p.amount_captured_cents AS captured FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.id = $1`, [id])).rows[0];

describe("board snapshot", () => {
  it("shows a new order with the pickup name only; strangers get 404 (no existence oracle)", async () => {
    const o = await placed();
    const snap = await getBoard(board, staff, { storeId: seedIds.bobaLab, view: "live" });
    const card = snap.orders.find((x) => x.order_id === o.id);
    expect(card).toMatchObject({ status: "PLACED", customer_label: "Wei L", item_count: 2, test_order: true, cancel_requested: false });
    // UUIDs are random hex and may contain "199": check every value except ids for the phone or email.
    const visible = JSON.stringify(card, (k, v: unknown) => (k.endsWith("_id") ? undefined : v));
    expect(visible).not.toMatch(/example\.test|4165550199|199/);
    expect(await codeOf(getBoard(board, stranger, { storeId: seedIds.bobaLab, view: "live" }))).toBe("NOT_FOUND");
    expect(await codeOf(acceptOrder(board, stranger, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 }))).toBe("NOT_FOUND");
  });
});

describe("accept / reject (ADR-007)", () => {
  it("accept sets the ready time and captures the authorized total after commit", async () => {
    const o = await placed();
    const card = await acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
    expect(card.status).toBe("ACCEPTED");
    expect(card.promised_ready_at).toBe(new Date(h.clock.now().getTime() + 15 * 60_000).toISOString());
    await drain(h);
    const r = await row(o.id);
    expect(r.pay).toBe("CAPTURED");
    expect(Number(r.captured)).toBe(o.checkout.totalCents);
  });

  it("a stale expected_version is 409 ORDER_CHANGED carrying the current order", async () => {
    const o = await placed();
    await acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 10 });
    const err = await rejectOrder(board, staff, { orderId: o.id, expectedVersion: o.version, reason: "TOO_BUSY" }).catch((e: unknown) => e);
    expect((err as Coded).code).toBe("ORDER_CHANGED");
    expect((err as Coded).details?.["order"]).toMatchObject({ order_id: o.id, status: "ACCEPTED" });
    expect((err as Coded).details?.["accepted_by"], "EC-082").toMatch(/^\S+$/); // a first name, nothing more
  });

  it("reject voids the hold once; the customer is never charged", async () => {
    const o = await placed();
    expect((await rejectOrder(board, staff, { orderId: o.id, expectedVersion: o.version, reason: "ITEM_UNAVAILABLE", detail: "Out of <b>tapioca</b>\u200B [here](https://x.test)" })).status).toBe("REJECTED");
    await drain(h);
    const r = await row(o.id);
    expect(r).toMatchObject({ pay: "VOIDED", cancel_reason: "ITEM_UNAVAILABLE" });
    expect(r.reject_reason_detail).not.toMatch(/<b>|\u200B|https?:/); // security review L2: 02 sanitizer on staff text
    expect(Number(r.captured)).toBe(0);
  });
});

describe("accept with changes (04 §6)", () => {
  it("removing one of two teas captures the repriced total; the application fee is unchanged", async () => {
    const o = await placed();
    const item = (await getBoard(board, staff, { storeId: seedIds.bobaLab, view: "live" })).orders.find((x) => x.order_id === o.id)?.items[0];
    if (!item) throw new Error("no item");
    const removals = [{ orderItemId: item.order_item_id, quantity: 1 }];
    const preview = await previewChanges(board, staff, o.id, removals);
    expect(preview.allowed).toBe(true);
    expect(preview.new_total_cents).toBeLessThan(o.checkout.totalCents);
    const card = await acceptWithChanges(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15, removals });
    expect(card).toMatchObject({ status: "ACCEPTED", item_count: 1, total_cents: preview.new_total_cents });
    await drain(h);
    const r = await row(o.id);
    expect(r.pay).toBe("CAPTURED");
    expect(Number(r.captured)).toBe(preview.new_total_cents);
    const told = await db.owner.query("SELECT payload->>'template' AS t FROM outbox WHERE aggregate_id = $1 AND topic = 'notify.send' AND payload->>'template' LIKE 'order.accepted%'", [o.id]);
    expect(told.rows.map((x: { t: string }) => x.t), "EC-083").toEqual(["order.accepted_with_changes"]);
    expect(Number(r.total_cents)).toBe(Number(r.subtotal_cents) - Number(r.discount_cents) + Number(r.service_fee_cents) + Number(r.delivery_fee_cents) + Number(r.tax_cents) + Number(r.tip_cents));
  });

  it("removing every item is refused (CHANGES_TOO_LARGE) and nothing changes", async () => {
    const o = await placed();
    const item = (await getBoard(board, staff, { storeId: seedIds.bobaLab, view: "live" })).orders.find((x) => x.order_id === o.id)?.items[0];
    if (!item) throw new Error("no item");
    const removals = [{ orderItemId: item.order_item_id, quantity: 2 }];
    expect((await previewChanges(board, staff, o.id, removals)).allowed).toBe(false);
    expect(await codeOf(acceptWithChanges(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15, removals }))).toBe("CHANGES_TOO_LARGE");
    expect((await row(o.id)).fulfillment_status).toBe("PLACED");
  });
});

describe("kitchen progress and pickup (08 §4.5)", () => {
  it("prep can be pushed back twice, then refused", async () => {
    const o = await placed();
    let card = await acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
    card = await adjustPrep(board, staff, { orderId: o.id, expectedVersion: card.version, addMinutes: 5 });
    card = await adjustPrep(board, staff, { orderId: o.id, expectedVersion: card.version, addMinutes: 10 });
    expect(card.prep_adjustments).toBe(2);
    expect(await codeOf(adjustPrep(board, staff, { orderId: o.id, expectedVersion: card.version, addMinutes: 5 }))).toBe("VALIDATION_FAILED");
  });

  it("EC-143: five wrong pickup codes lock for five minutes; the right code after the lock completes the order", async () => {
    const o = await placed();
    let card = await acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
    card = await markPreparing(board, staff, { orderId: o.id, expectedVersion: card.version });
    card = await markReady(board, staff, { orderId: o.id, expectedVersion: card.version });
    expect(card.status).toBe("READY");
    const code = (await row(o.id)).pickup_code as string;
    const wrong = code === "0000" ? "1111" : "0000";
    for (let i = 4; i >= 1; i--) expect(await verifyPickup(board, staff, o.id, wrong)).toEqual({ result: "WRONG_CODE", attemptsLeft: i });
    expect((await verifyPickup(board, staff, o.id, wrong)).result).toBe("LOCKED");
    expect((await verifyPickup(board, staff, o.id, code)).result).toBe("LOCKED");
    h.clock.advance(5 * 60_000);
    const ok = await verifyPickup(board, staff, o.id, code);
    expect(ok.result).toBe("VERIFIED");
    expect((await row(o.id)).fulfillment_status).toBe("COMPLETED");
  });

  it("handover without the code needs a manager", async () => {
    const o = await placed();
    let card = await acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
    card = await markReady(board, staff, { orderId: o.id, expectedVersion: card.version });
    expect(await codeOf(handoverOverride(board, staff, { orderId: o.id, expectedVersion: card.version, reason: "Phone died" }))).toBe("ROLE_NOT_ALLOWED");
    expect((await handoverOverride(board, manager, { orderId: o.id, expectedVersion: card.version, reason: "Phone died" })).status).toBe("COMPLETED");
  });
});

describe("EC-163 cancel request after acceptance", () => {
  it("approving cancels the order and refunds the captured amount in full", async () => {
    const o = await placed();
    await acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
    await drain(h);
    expect((await cancelOrder(h.deps, o.checkout.actor, { cartId: o.checkout.cartId }, "CHANGED_MIND")).result).toBe("CANCEL_REQUESTED");
    const card = (await getBoard(board, staff, { storeId: seedIds.bobaLab, view: "live" })).orders.find((x) => x.order_id === o.id);
    expect(card?.cancel_requested).toBe(true);
    const v = card?.version ?? -1;
    // 08 §2: STAFF may not refund; a MANAGER needs a fresh sign-in (≤ 10 min) and stays within $50.
    expect(await codeOf(answerCancelRequest(board, staff, { orderId: o.id, expectedVersion: v, approve: true, recentAuthAt: h.clock.now() }))).toBe("ROLE_NOT_ALLOWED");
    expect(await codeOf(answerCancelRequest(board, manager, { orderId: o.id, expectedVersion: v, approve: true, recentAuthAt: null }))).toBe("STEP_UP_REQUIRED");
    const stale = new Date(h.clock.now().getTime() - 11 * 60_000);
    expect(await codeOf(answerCancelRequest(board, manager, { orderId: o.id, expectedVersion: v, approve: true, recentAuthAt: stale }))).toBe("STEP_UP_REQUIRED");
    const answered = await answerCancelRequest(board, manager, { orderId: o.id, expectedVersion: v, approve: true, recentAuthAt: h.clock.now() });
    expect(answered.cancel_requested).toBe(false);
    await drain(h);
    const r = await row(o.id);
    expect(r.fulfillment_status).toBe("CANCELED");
    const refund = await db.owner.query("SELECT amount_cents, status FROM refunds WHERE order_id = $1", [o.id]);
    expect(refund.rows).toHaveLength(1);
    expect(Number(refund.rows[0].amount_cents)).toBe(o.checkout.totalCents);
  });
});

describe("MRC-018 all my stores", () => {
  it("shows only the person's own stores, each order with its store; strangers get an empty board", async () => {
    const o = await placed();
    const all = await getBoard(board, staff, { storeId: null, view: "live" });
    expect(all.stores.map((s) => s.store_id)).toEqual([seedIds.bobaLab]);
    expect(all.orders.find((x) => x.order_id === o.id)?.store_id).toBe(seedIds.bobaLab);
    expect(all.orders.every((x) => x.store_id === seedIds.bobaLab)).toBe(true);
    const before = String(BigInt(all.last_event_id) - 1n);
    expect((await storeEventsSince(board, staff, null, before)).length).toBeGreaterThan(0);
    const none = await getBoard(board, stranger, { storeId: null, view: "live" }).catch((e: unknown) => (e as Coded).code);
    expect(none === "NOT_FOUND" || (none as { orders: unknown[] }).orders.length === 0).toBe(true);
    const events = await storeEventsSince(board, stranger, null, "0").catch(() => []);
    expect(events).toEqual([]);
  });
});

describe("pauses (08 §5)", () => {
  const status = async () => (await db.owner.query("SELECT status, pause_reason, paused_until FROM stores WHERE id = $1", [seedIds.bobaLab])).rows[0];
  it("a timed pause ends by itself; one without an end waits", async () => {
    await pauseStore(board, manager, seedIds.bobaLab, { minutes: 15, untilResume: false });
    await endPauses(h.sys);
    expect((await status()).status).toBe("PAUSED");
    h.clock.advance(15 * 60_000);
    await endPauses(h.sys);
    expect(await status()).toEqual({ status: "LIVE", pause_reason: null, paused_until: null });
    await pauseStore(board, manager, seedIds.bobaLab, { minutes: null, untilResume: true });
    h.clock.advance(48 * 60 * 60_000);
    await endPauses(h.sys);
    expect((await status()).status).toBe("PAUSED");
    await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1", [seedIds.bobaLab]);
  });
});

describe("who may pause (08 §2, security review)", () => {
  const paused = async () => (await db.owner.query("SELECT status, paused_until FROM stores WHERE id = $1", [seedIds.bobaLab])).rows[0];
  it("staff can pause for minutes, but can't set, shorten or get round a pause without an end", async () => {
    expect(await codeOf(pauseStore(board, staff, seedIds.bobaLab, { minutes: 15, untilResume: true }))).toBe("ROLE_NOT_ALLOWED");
    await pauseStore(board, staff, seedIds.bobaLab, { minutes: 15, untilResume: false });
    await pauseStore(board, manager, seedIds.bobaLab, { minutes: null, untilResume: true });
    expect(await codeOf(pauseStore(board, staff, seedIds.bobaLab, { minutes: 15, untilResume: false }))).toBe("ROLE_NOT_ALLOWED");
    expect(await paused()).toEqual({ status: "PAUSED", paused_until: null });
    // DJL Order suspends the store while a pause and a resume are on their way: both wait, look again, and leave it suspended.
    await db.owner.query("BEGIN");
    await db.owner.query("UPDATE stores SET status = 'SUSPENDED', pause_reason = NULL, version = version + 1 WHERE id = $1", [seedIds.bobaLab]);
    const late = Promise.all([codeOf(resumeStore(board, manager, seedIds.bobaLab)), codeOf(pauseStore(board, manager, seedIds.bobaLab, { minutes: 15, untilResume: false }))]);
    await new Promise((done) => setTimeout(done, 300));
    await db.owner.query("COMMIT");
    expect((await late)[1]).toBe("INVALID_TRANSITION");
    expect((await paused()).status).toBe("SUSPENDED");
    await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1", [seedIds.bobaLab]);
  });
});

describe("a repeated tap (AGENTS §5, MRC-012)", () => {
  const versionOf = async (id: string) => (await db.owner.query("SELECT version FROM orders WHERE id = $1", [id])).rows[0].version as number;
  it("the same key adds ten minutes once, even when the order moved on; a new key is checked against the version", async () => {
    const o = await placed();
    await acceptOrder(board, staff, { orderId: o.id, expectedVersion: await versionOf(o.id), prepMinutes: 15 });
    const input = { orderId: o.id, expectedVersion: await versionOf(o.id), addMinutes: 10 as const, idempotencyKey: `tap-${o.id}` };
    const first = await adjustPrep(board, staff, input);
    const again = await adjustPrep(board, staff, input);
    expect(again).toMatchObject({ prep_adjustments: 1, promised_ready_at: first.promised_ready_at });
    // The browser retries with the newer version after a charge moved the order: still the same tap.
    expect((await adjustPrep(board, staff, { ...input, expectedVersion: again.version })).prep_adjustments).toBe(1);
    expect(await codeOf(adjustPrep(board, staff, { ...input, addMinutes: 5 }))).toBe("IDEMPOTENCY_CONFLICT");
    expect(await codeOf(adjustPrep(board, staff, { ...input, idempotencyKey: `tap2-${o.id}` }))).toBe("ORDER_CHANGED");
    expect(await codeOf(adjustPrep(board, stranger, input))).toBe("NOT_FOUND");
  });
});

describe("SSE tail and missed orders", () => {
  it("returns this store's timeline ids after a known id, ids only", async () => {
    const before = (await getBoard(board, staff, { storeId: seedIds.bobaLab, view: "live" })).last_event_id;
    const o = await placed();
    const events = await storeEventsSince(board, staff, seedIds.bobaLab, before);
    expect(events.some((e) => e.order_id === o.id && e.type === "order.placed")).toBe(true);
    expect(Object.keys(events[0] ?? {}).sort()).toEqual(["at", "id", "order_id", "type"]);
    expect(await codeOf(storeEventsSince(board, stranger, seedIds.bobaLab, "0"))).toBe("NOT_FOUND");
  });

  it("the third missed order of the day pauses the store for 30 minutes (08 §3)", async () => {
    const missedBefore = (await getBoard(board, staff, { storeId: seedIds.bobaLab, view: "missed" })).missed_today;
    // Orders left unanswered by the tests above run out too and count, so the pause may come before three new ones.
    const paused = async () => (await db.owner.query("SELECT 1 FROM stores WHERE id = $1 AND status = 'PAUSED'", [seedIds.bobaLab])).rows.length > 0;
    for (let i = missedBefore; i < 3 && !(await paused()); i++) {
      await placed();
      h.clock.advance(4 * 60_000); // past the 180 s accept window
      await drain(h);
    }
    const store = (await db.owner.query("SELECT status, pause_reason FROM stores WHERE id = $1", [seedIds.bobaLab])).rows[0];
    expect(store).toMatchObject({ status: "PAUSED", pause_reason: "MISSED_ORDERS" });
    expect((await getBoard(board, staff, { storeId: seedIds.bobaLab, view: "missed" })).orders.length).toBeGreaterThanOrEqual(3);
  });

  it("a long tail nobody marked as done never pushes a new order off the board", async () => {
    await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, paused_until = NULL, version = version + 1 WHERE id = $1", [seedIds.bobaLab]);
    const o = await placed();
    await db.owner.query("BEGIN");
    await db.owner.query("SET LOCAL session_replication_role = replica"); // copies share no checkout, quote or cart with the original
    await db.owner.query(`CREATE TEMP TABLE tail ON COMMIT DROP AS SELECT o.*, g FROM orders o, generate_series(1, 210) g WHERE id = $1`, [o.id]);
    await db.owner.query(`UPDATE tail SET id = gen_random_uuid(), checkout_id = gen_random_uuid(), quote_id = gen_random_uuid(), cart_id = gen_random_uuid(),
      fulfillment_status = 'ACCEPTED', placed_at = placed_at - g * interval '1 hour'`);
    await db.owner.query("ALTER TABLE tail DROP COLUMN g");
    await db.owner.query("INSERT INTO orders SELECT * FROM tail");
    await db.owner.query("COMMIT");
    const { orders } = await getBoard(board, staff, { storeId: seedIds.bobaLab, view: "live" });
    expect(orders).toHaveLength(200);
    expect(orders.at(-1)?.order_id).toBe(o.id); // oldest first on the screen, as before
  });
});
