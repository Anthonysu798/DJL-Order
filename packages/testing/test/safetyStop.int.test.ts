// Food-safety stops on real Postgres (09 §2; S2, EC-165, EC-242–245): the payment page that was already open, the order
// nobody accepted, the courier, the two people who lift it, and the race between a stop and a payment.
import { PaymentsProviderError } from "@maple/adapters";
import {
  acceptOrder, acceptWithChanges, applyDeliverySnapshot, actOnException, actOnStop, actOnStore, assignDriver, autoAcceptTestOrder, dispatchDelivery, finishOrders, getAdminStore, getOrderStatus, getStoreStop, handoverOverride, inSystemTx, listAffected, markReady, onAuthorized,
  cancelApproved, queueCancel, raiseStuckEffects, resumeStore, reviewAffected, saleStopped, startStop, stopStore, verifyPickup, type AdminActor, type AdminDeps, type BoardDeps, type MerchantActor,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { liftSteps, NOTE, REASON, staffOf } from "./safetyStop.fixture.ts";
import { BOBA_ACCOUNT, deliver, drain, guestDeliveryReadyToPay, guestReadyToPay, harness, orderFor, seedIds, type Harness, type PaidCheckout } from "./paymentsFlow.fixture.ts";

const STORE = seedIds.bobaLab;
const actorAs = (id: string, role: "OWNER" | "MANAGER" | "STAFF"): MerchantActor => ({ userId: id, merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: (s) => (s === STORE ? role : null) });
const staff = actorAs("00000000-0000-7000-8000-000000000004", "STAFF");
const manager = actorAs("00000000-0000-7000-8000-000000000008", "MANAGER");
const stranger: MerchantActor = { userId: "00000000-0000-7000-8000-000000000012", merchantIds: [], roleFor: () => null };
let db: TestDb;
let h: Harness;
let deps: AdminDeps;
let board: BoardDeps;
let n = 5000;
let day = 0;

const { admin, ops, support } = staffOf(() => h);
const { allGreen, letGoOn, lift } = liftSteps(() => ({ db, h, deps }));
const one = async (sql: string, args: unknown[] = []) => (await db.owner.query(sql, args)).rows[0];
const failure = async (p: Promise<unknown>) => p.then(() => ({ code: "none", details: {} as Record<string, unknown> }), (e: unknown) => e as { code: string; details: Record<string, unknown> });
const stop = () => stopStore(deps, manager, STORE, { note: NOTE, hours_back: 1 }, `stop-${++n}-key`);
const authorize = (c: PaidCheckout) => h.mock.simulateConfirm(c.clientSecret, "authorize");
const checkoutOf = (c: PaidCheckout) => one("SELECT c.status, c.stripe_payment_intent_id AS pi, k.status AS cart FROM checkouts c JOIN carts k ON k.id = c.cart_id WHERE c.id = $1", [c.checkoutId]);
const order = (id: string) => one("SELECT o.*, p.status AS pay FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.id = $1", [id]);
/** Until another session stands still because of a lock this one holds: that is what orders the two, not the time that passed. */
async function heldBackBy(holder: { query: (sql: string) => Promise<{ rows: { pid: number }[] }> }): Promise<void> {
  const pid = (await holder.query("SELECT pg_backend_pid() AS pid")).rows[0]?.pid;
  await vi.waitFor(async () => {
    const { rows } = await db.owner.query("SELECT wait_event_type FROM pg_stat_activity WHERE $1 = ANY (pg_blocking_pids(pid)) AND query LIKE '%FROM stores%'", [pid]);
    expect(rows).toEqual([{ wait_event_type: "Lock" }]);
  }, { timeout: 20_000, interval: 20 });
}
const holds = () => Object.values(h.mock.store.read().intents).filter((i) => i.status === "requires_capture").length;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  deps = { ...h.sys, requireMfa: false };
  board = { pool: h.deps.pool, clock: h.clock };
  h.handlers["order.cancel_approved"] = (row) => cancelApproved(h.sys, row);
  h.handlers["delivery.create"] = (row) => dispatchDelivery({ pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.deps.piiKey, delivery: h.courier }, row);
});
afterAll(async () => { await db.dispose(); });
beforeEach(async () => {
  await db.owner.query("UPDATE orders SET fulfillment_status = 'COMPLETED', completed_at = now(), version = version + 1 WHERE fulfillment_status IN ('ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY')"); // the kitchen is empty
  await db.owner.query("DELETE FROM safety_order_reviews");
  await db.owner.query("DELETE FROM safety_incidents");
  await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, paused_until = NULL, review_only = false, auto_accept = false, version = version + 1 WHERE id = $1", [STORE]);
  h.clock.set(new Date(Date.parse("2027-01-15T17:00:00Z") + ++day * 86_400_000).toISOString()); // noon of a new day, whatever the last test did to the clock
});

async function placed(): Promise<{ id: string; version: number; checkout: PaidCheckout }> {
  const checkout = await guestReadyToPay(h, ++n);
  await deliver(h, authorize(checkout));
  const o = await orderFor(db.owner, checkout.checkoutId);
  if (!o) throw new Error("no order");
  return { id: o.id, version: (await one("SELECT version FROM orders WHERE id = $1", [o.id])).version, checkout };
}
const accept = (o: { id: string; version: number }) => acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });

describe("a payment page that was already open (EC-243)", () => {
  it("makes no order, releases the hold, ends the checkout as 'nothing was charged' and then opens the cart", async () => {
    const c = await guestReadyToPay(h, ++n);
    await stop();
    await deliver(h, authorize(c));
    expect(await orderFor(db.owner, c.checkoutId)).toBeUndefined();
    expect(await checkoutOf(c)).toMatchObject({ status: "ABANDONED", cart: "OPEN" });
    expect(h.mock.store.read().intents[(await checkoutOf(c)).pi]?.status).toBe("canceled");
    expect(await getOrderStatus(h.deps, c.actor, { cartId: c.cartId })).toMatchObject({ charged: "NOT_CHARGED", link_expired: true });
    expect((await one("SELECT count(*)::int AS n FROM order_exceptions WHERE details->>'checkout_id' = $1", [c.checkoutId])).n).toBe(0);
  });

  it("the same news again, and a sweep, change nothing", async () => {
    const c = await guestReadyToPay(h, ++n);
    await stop();
    const events = authorize(c);
    await deliver(h, events);
    await deliver(h, events.map((e) => ({ ...e, id: `${e.id}_again` })));
    expect((await one("SELECT count(*)::int AS n FROM outbox WHERE topic = 'payment.void' AND aggregate_id = $1", [c.checkoutId])).n).toBe(1);
    expect((await checkoutOf(c)).status).toBe("ABANDONED");
  });

  it("a release that gets no answer is asked again with the same key, the cart stays locked, and staff hear if it never works", async () => {
    const c = await guestReadyToPay(h, ++n);
    await stop();
    const cancel = vi.spyOn(h.mock, "cancelAuthorization").mockRejectedValueOnce(new PaymentsProviderError("UNKNOWN_OUTCOME", "timeout")).mockRejectedValueOnce(new PaymentsProviderError("UNKNOWN_OUTCOME", "timeout"));
    try {
      await deliver(h, authorize(c));
      expect(await checkoutOf(c)).toMatchObject({ status: "ABANDONED", cart: "LOCKED" }); // the money is still held
      const { pi } = await checkoutOf(c);
      expect(await onAuthorized(h.sys, pi, BOBA_ACCOUNT)).toBe("STOPPED"); // a late event while the release waits
      await db.owner.query("UPDATE outbox SET attempts = 5, created_at = $2, available_at = $3 WHERE effect_key = $1", [`void-stopped:${pi}`, new Date(h.clock.now().getTime() - 3_600_000), new Date(h.clock.now().getTime() + 60_000)]);
      await raiseStuckEffects(h.sys);
      await raiseStuckEffects(h.sys);
      expect((await one("SELECT count(*)::int AS n FROM order_exceptions WHERE type = 'PAYMENT_UNKNOWN' AND details->>'checkout_id' = $1", [c.checkoutId])).n).toBe(1);
      for (let i = 0; i < 3; i++) { h.clock.advance(120_000); await drain(h); }
      expect(await checkoutOf(c)).toMatchObject({ cart: "OPEN" });
      expect(new Set(cancel.mock.calls.map((x) => x[1]))).toEqual(new Set([`void-stopped:${pi}`]));
    } finally { cancel.mockRestore(); }
  });

  it("EC-242, EC-245: a place that closed or a licence that ran out stops a payment too, but not the reviewers' test store", async () => {
    const permitEnds = (day: string) => db.owner.query("UPDATE store_permits SET expires_on = $2 WHERE store_id = $1 AND kind = 'FOOD_PREMISES'", [STORE, day]);
    const place = (status: string) => db.owner.query("UPDATE service_areas SET status = $1 WHERE province = 'ON' AND city_key = ''", [status]);
    const byPlace = await guestReadyToPay(h, ++n);
    const byPermit = await guestReadyToPay(h, ++n);
    const forReview = await guestReadyToPay(h, ++n);
    const why = (now = h.clock.now()) => inSystemTx(h.sys.pool, (tx) => saleStopped(tx, STORE, now));
    try {
      await place("CLOSED");
      expect(await why()).toBe("AREA_CLOSED");
      await deliver(h, authorize(byPlace));
      await place("OPEN");
      await permitEnds("2027-01-15");
      expect(await why(new Date("2027-01-16T04:59:00Z"))).toBeNull(); // 23:59 in Toronto on the last day
      expect(await why(new Date("2027-01-16T05:01:00Z"))).toBe("PERMIT");
      await permitEnds("2027-01-14");
      await deliver(h, authorize(byPermit));
      await db.owner.query("UPDATE stores SET review_only = true, version = version + 1 WHERE id = $1", [STORE]);
      await deliver(h, authorize(forReview));
    } finally { await place("OPEN"); await permitEnds("2035-12-31"); }
    expect(await orderFor(db.owner, byPlace.checkoutId)).toBeUndefined();
    expect(await orderFor(db.owner, byPermit.checkoutId)).toBeUndefined();
    expect(await orderFor(db.owner, forReview.checkoutId)).toBeDefined();
  });
});

it("EC-245: paid at 23:59 on the licence's last day is an order, also when the bank answers after midnight", async () => {
  await db.owner.query("UPDATE store_hours SET closes_at = '02:00' WHERE store_id = $1", [STORE]); // open past midnight
  await db.owner.query("UPDATE store_permits SET expires_on = '2027-03-10' WHERE store_id = $1 AND kind = 'FOOD_PREMISES'", [STORE]);
  try {
    h.clock.set("2027-03-11T04:40:00Z"); // 23:40 in Toronto
    const inTime = await guestReadyToPay(h, ++n);
    const tapped = await one("SELECT payment_started_at FROM checkouts WHERE id = $1", [inTime.checkoutId]);
    expect(tapped.payment_started_at).not.toBeNull();
    h.clock.set("2027-03-11T05:02:00Z");
    await deliver(h, authorize(inTime));
    expect(await orderFor(db.owner, inTime.checkoutId)).toBeDefined();
    expect((await failure(guestReadyToPay(h, ++n))).code).toBe("STORE_PAUSED"); // a new one after midnight is not
  } finally {
    await db.owner.query("UPDATE store_permits SET expires_on = '2035-12-31' WHERE store_id = $1", [STORE]);
  }
});

describe("orders that already exist (EC-243)", () => {
  it("one nobody accepted is canceled and released by the stop; one in the kitchen becomes a staff item", async () => {
    const waiting = await placed();
    const cooking = await placed();
    await accept(cooking);
    await drain(h);
    await stop();
    await drain(h);
    expect(await order(waiting.id)).toMatchObject({ fulfillment_status: "CANCELED", pay: "VOIDED" });
    expect((await one("SELECT payload->>'template' AS t FROM outbox WHERE topic = 'notify.send' AND aggregate_id = $1 ORDER BY id DESC LIMIT 1", [waiting.id])).t).toBe("order.rejected");
    expect(await order(cooking.id)).toMatchObject({ fulfillment_status: "ACCEPTED", pay: "CAPTURED", exception_status: "OPEN" });
    expect(await one("SELECT type, severity FROM order_exceptions WHERE order_id = $1", [cooking.id])).toEqual({ type: "SAFETY_STOP", severity: "P0" });
  });

  it("accept, accept with changes and auto-accept are refused; the tablet gets the canceled order, and a retry hears the same", async () => {
    const [a, b, c] = [await placed(), await placed(), await placed()];
    await stop(); // its worker step has not run yet: the tablet is faster
    const tap = { orderId: a.id, expectedVersion: a.version, prepMinutes: 15, idempotencyKey: "tablet-tap-0001" };
    for (let i = 0; i < 2; i++) expect(await failure(acceptOrder(board, staff, tap))).toMatchObject({ code: "ORDER_CHANGED", details: { order: { status: "CANCELED" } } });
    expect((await failure(acceptWithChanges(board, staff, { orderId: b.id, expectedVersion: b.version, prepMinutes: 15, removals: [] }))).code).toBe("ORDER_CHANGED");
    await autoAcceptTestOrder(h.sys, { id: "1", topic: "order.auto_accept", aggregateId: c.id, effectKey: "x", payload: { order_id: c.id }, attempts: 1 });
    await drain(h);
    for (const o of [a, b, c]) expect(await order(o.id)).toMatchObject({ fulfillment_status: "CANCELED", pay: "VOIDED" });
  });

  it("no food leaves the kitchen: ready, code and override are refused, the no-show timer waits, and staff can still cancel and refund", async () => {
    const [making, ready] = [await placed(), await placed()];
    for (const o of [making, ready]) await accept(o);
    await drain(h);
    await markReady(board, staff, { orderId: ready.id, expectedVersion: (await order(ready.id)).version });
    await stop();
    const held = { code: "INVALID_TRANSITION", message: "Don't hand this order over. Orders are stopped here.", details: { reason: "SAFETY_STOP" } };
    expect(await failure(markReady(board, staff, { orderId: making.id, expectedVersion: (await order(making.id)).version }))).toMatchObject(held);
    const code = (await order(ready.id)).pickup_code as string;
    expect(await failure(verifyPickup(board, staff, ready.id, code))).toMatchObject(held);
    expect(await failure(handoverOverride(board, manager, { orderId: ready.id, expectedVersion: (await order(ready.id)).version, reason: "Regular customer" }))).toMatchObject(held);
    expect((await order(ready.id)).pickup_code_failures).toBe(0);
    h.clock.advance(2 * 3_600_000);
    await finishOrders(h.sys);
    expect((await order(ready.id)).fulfillment_status).toBe("READY"); // never "not collected", which gives no refund
    await inSystemTx(h.sys.pool, (tx) => queueCancel(tx, { orderId: ready.id, why: "SUPPORT", by: { kind: "ADMIN", id: ops().userId }, now: h.clock.now() }));
    await drain(h);
    expect(await order(ready.id)).toMatchObject({ fulfillment_status: "CANCELED", refund_status: "FULL" });
    await db.owner.query("DELETE FROM safety_incidents");
    expect(await markReady(board, staff, { orderId: making.id, expectedVersion: (await order(making.id)).version })).toMatchObject({ status: "READY" });
  });

  it("a courier company that already took the food is recorded, and staff get the item; that delivery carries on", async () => {
    const paid = await guestDeliveryReadyToPay(h, ++n);
    await deliver(h, authorize(paid));
    const o = await orderFor(db.owner, paid.checkoutId);
    if (!o) throw new Error("no order");
    await accept({ id: o.id, version: (await order(o.id)).version });
    await drain(h);
    const courierSays = async (status: "PICKED_UP" | "DELIVERED") => {
      const { rows } = await db.owner.query("SELECT id, external_delivery_id FROM deliveries WHERE order_id = $1", [o.id]);
      const known = await h.courier.get(rows[0].external_delivery_id);
      if (!known) throw new Error("the courier company does not know it");
      await inSystemTx(h.sys.pool, async (tx) => {
        await tx.query("SELECT 1 FROM orders WHERE id = $1 FOR UPDATE", [o.id]);
        const d = (await tx.query("SELECT d.id, d.order_id, o.store_id, d.attempt, d.status, d.external_delivery_id FROM deliveries d JOIN orders o ON o.id = d.order_id WHERE d.id = $1 FOR UPDATE OF d", [rows[0].id])).rows[0];
        await applyDeliverySnapshot(tx, d, { ...known, status, eventId: `evt-${status}` }, h.clock.now());
      });
    };
    await startStop(deps, ops(), STORE, { note: NOTE, hours_back: 1 }, `courier-${++n}`);
    await courierSays("PICKED_UP");
    expect((await order(o.id)).fulfillment_status).toBe("OUT_FOR_DELIVERY");
    expect(await one("SELECT severity, details->>'reason' AS reason FROM order_exceptions WHERE order_id = $1 AND type = 'SAFETY_STOP'", [o.id])).toEqual({ severity: "P0", reason: "courier_took_it" });
    await courierSays("DELIVERED");
    expect((await order(o.id)).fulfillment_status).toBe("DELIVERED");
  });

  it("no courier and no driver for food from a stopped kitchen; staff are told, and once they let it go on and the stop is lifted a courier is asked again", async () => {
    const paid = await guestDeliveryReadyToPay(h, ++n);
    await deliver(h, authorize(paid));
    const o = await orderFor(db.owner, paid.checkoutId);
    if (!o) throw new Error("no order");
    await accept({ id: o.id, version: (await order(o.id)).version });
    await stop(); // accepted, but the charge and the courier have not run
    await drain(h);
    expect((await one("SELECT count(*)::int AS n FROM deliveries WHERE order_id = $1", [o.id])).n).toBe(0);
    const item = await one("SELECT id, type, version FROM order_exceptions WHERE order_id = $1", [o.id]);
    expect(item.type).toBe("SAFETY_STOP"); // not "no courier": the customer is not offered to collect it
    await db.owner.query("UPDATE orders SET delivery_mode = 'MERCHANT_DRIVERS', version = version + 1 WHERE id = $1", [o.id]);
    expect(await failure(assignDriver({ ...board, tokenPepper: h.deps.tokenPepper }, staff, { orderId: o.id, expectedVersion: (await order(o.id)).version, driverId: "00000000-0000-7000-8000-000000000001" })))
      .toMatchObject({ code: "INVALID_TRANSITION", details: { reason: "SAFETY_STOP" } });
    await db.owner.query("UPDATE orders SET delivery_mode = 'PLATFORM_COURIER_API', version = version + 1 WHERE id = $1", [o.id]);
    const again = { action: "redispatch" as const, expected_version: item.version, reason: "The kitchen is safe again" };
    expect((await failure(actOnException(deps, ops(), item.id, again))).code).toBe("VALIDATION_FAILED"); // decide first
    const { id } = await one("SELECT id FROM safety_incidents");
    for (const x of (await listAffected(deps, ops(), id, null)).orders) await reviewAffected(deps, ops(), id, x.id, { outcome: "NOT_AFFECTED" });
    const refused = await failure(actOnStop(deps, ops(), id, { action: "clear", note: REASON }));
    expect(refused.details).toMatchObject({ reason: "ORDERS_WAITING", left: 1, orders: [{ id: o.id }] });
    expect((await getAdminStore(deps, ops(), STORE)).stops[0]?.waiting.map((x) => x.id)).toEqual([o.id]);
    await letGoOn(o.id);
    await lift(id);
    await drain(h);
    expect((await one("SELECT count(*)::int AS n, min(status) AS status FROM deliveries WHERE order_id = $1", [o.id]))).toEqual({ n: 1, status: "REQUESTED" });
  });

  it("a courier request that may have worked is looked up even while stopped, and never sent a second time", async () => {
    const paid = await guestDeliveryReadyToPay(h, ++n);
    await deliver(h, authorize(paid));
    const o = await orderFor(db.owner, paid.checkoutId);
    if (!o) throw new Error("no order");
    const create = vi.spyOn(h.courier, "create").mockRejectedValueOnce(Object.assign(new Error("timeout"), { name: "DeliveryAdapterError", kind: "UNKNOWN_OUTCOME" }));
    try {
      await accept({ id: o.id, version: (await order(o.id)).version });
      await drain(h);
      await stop();
      h.clock.advance(60_000);
      await drain(h);
      expect(create).toHaveBeenCalledTimes(1);
      expect(await one("SELECT status, failure_reason FROM deliveries WHERE order_id = $1", [o.id])).toEqual({ status: "FAILED", failure_reason: "SAFETY_STOP" });
    } finally { create.mockRestore(); }
  });
});

describe("a stop and a payment at the same moment", () => {
  it("eight times at once: no order is left standing at a stopped store, and no money stays held", async () => {
    for (let i = 0; i < 8; i++) {
      await db.owner.query("DELETE FROM safety_incidents");
      await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1", [STORE]);
      const c = await guestReadyToPay(h, ++n);
      const before = holds();
      await Promise.all([deliver(h, authorize(c)), stop()]);
      await drain(h);
      const o = await orderFor(db.owner, c.checkoutId);
      if (o) expect(o).toMatchObject({ fulfillment_status: "CANCELED", payment_status: "VOIDED" });
      else expect(await checkoutOf(c)).toMatchObject({ status: "ABANDONED", cart: "OPEN" });
      expect(holds()).toBe(before);
    }
  });

  it("whoever has the store row first wins, and the other one sees it", async () => {
    const c = await guestReadyToPay(h, ++n);
    const [event] = authorize(c);
    const pi = Object.values(h.mock.store.read().intents).find((i) => i.metadata["checkout_id"] === c.checkoutId)?.id ?? "";
    expect(event).toBeDefined();
    // The stop is written but not committed: the payment waits for it, and then is refused.
    const holder = await h.sys.pool.connect();
    try {
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM stores WHERE id = $1 FOR UPDATE", [STORE]);
      await holder.query("INSERT INTO safety_incidents (id, store_id, opened_kind, opened_by, note, orders_since, opened_at) VALUES (gen_random_uuid(), $1, 'STAFF', $2, $3, now(), now())", [STORE, admin().userId, NOTE]);
      let settled = false;
      const outcome = onAuthorized(h.sys, pi, BOBA_ACCOUNT).finally(() => { settled = true; });
      await heldBackBy(holder);
      expect(settled).toBe(false);
      await holder.query("COMMIT");
      expect(await outcome).toBe("STOPPED");
      // The other way round: a payment that already looked holds the stop back until its order is written.
      await db.owner.query("DELETE FROM safety_incidents");
      await holder.query("BEGIN");
      expect(await saleStopped(holder, STORE, h.clock.now())).toBeNull();
      let stopped = false;
      const starting = stop().finally(() => { stopped = true; });
      await heldBackBy(holder);
      expect(stopped).toBe(false);
      await holder.query("COMMIT");
      expect(await starting).toMatchObject({ stopped: true });
    } finally { await holder.query("ROLLBACK").catch(() => undefined); holder.release(); }
  });
});

describe("starting and lifting a stop (09 §2, EC-244)", () => {
  it("counts the hours back on the server's clock", async () => {
    await stopStore(deps, manager, STORE, { note: NOTE, hours_back: 24 }, `clock-${++n}-key`);
    const { orders_since, opened_at } = await one("SELECT orders_since, opened_at FROM safety_incidents WHERE store_id = $1", [STORE]);
    expect(opened_at).toEqual(h.clock.now());
    expect(opened_at.getTime() - orders_since.getTime()).toBe(86_400_000);
  });


  it("a manager can start one, staff of the restaurant and strangers can't, and a second tap is the same stop", async () => {
    const body = { note: NOTE, hours_back: 1 };
    expect((await failure(stopStore(deps, staff, STORE, body, "tap-0000001"))).code).toBe("ROLE_NOT_ALLOWED");
    expect((await failure(stopStore(deps, stranger, STORE, body, "tap-0000001"))).code).toBe("NOT_FOUND");
    expect((await failure(startStop(deps, support(), STORE, body, "tap-0000001"))).code).toBe("ROLE_NOT_ALLOWED");
    expect((await failure(stopStore(deps, manager, STORE, { ...body, hours_back: 61 * 24 }, "tap-0000002"))).code).toBe("VALIDATION_FAILED");
    for (let i = 0; i < 2; i++) expect(await stopStore(deps, manager, STORE, body, "tap-0000003")).toMatchObject({ stopped: true });
    expect((await one("SELECT count(*)::int AS n FROM safety_incidents")).n).toBe(1);
    expect(await one("SELECT status, pause_reason FROM stores WHERE id = $1", [STORE])).toEqual({ status: "SUSPENDED", pause_reason: "FOOD_SAFETY" });
    expect(await getStoreStop(deps, staff, STORE)).toMatchObject({ stopped: true });
    expect((await db.owner.query("SELECT topic, payload->>'template' AS t FROM outbox WHERE topic IN ('merchant.notify','admin.alert') ORDER BY id DESC LIMIT 2")).rows)
      .toEqual(expect.arrayContaining([{ topic: "admin.alert", t: "admin.food_safety" }, { topic: "merchant.notify", t: "store.suspended_food_safety" }]));
  });

  it("two stops: each needs every order looked at and two people; the store is back only after the last", async () => {
    h.clock.advance(2 * 3_600_000); // orders of the tests before this one are older than the hour looked at
    const eaten = await placed();
    await accept(eaten);
    const charged = await placed(); // canceled later, but it was charged: it counts
    await accept(charged);
    await drain(h);
    await db.owner.query("UPDATE orders SET fulfillment_status = 'CANCELED', canceled_at = now(), version = version + 1 WHERE id = $1", [charged.id]);
    const declined = await placed();
    await db.owner.query("UPDATE orders SET fulfillment_status = 'REJECTED', version = version + 1 WHERE id = $1", [declined.id]);
    await db.owner.query("UPDATE orders SET fulfillment_status = 'COMPLETED', completed_at = now(), version = version + 1 WHERE id = $1", [eaten.id]);
    await allGreen();
    expect((await getAdminStore(deps, ops(), STORE)).blockers).toEqual([]);
    await stopStore(deps, manager, STORE, { note: NOTE, hours_back: 1 }, `two-${++n}-stops`);
    const both = await startStop(deps, ops(), STORE, { note: "A second report, about the taro drink.", hours_back: 0 }, `two-${++n}-stops`);
    expect(both.stops).toHaveLength(2);
    const first = both.stops.find((s) => s.opened_by === "RESTAURANT")?.id ?? "";
    const second = both.stops.find((s) => s.opened_by === "STAFF")?.id ?? "";

    const listed = (await listAffected(deps, ops(), first, null)).orders.map((o) => o.id);
    expect(listed).toEqual(expect.arrayContaining([eaten.id, charged.id]));
    expect(listed).not.toContain(declined.id);
    expect((await failure(actOnStop(deps, ops(), first, { action: "clear", note: REASON }))).details).toMatchObject({ reason: "ORDERS_LEFT" });
    expect((await failure(reviewAffected(deps, ops(), first, declined.id, { outcome: "CONTACTED" }))).code).toBe("NOT_FOUND");
    for (const id of listed) await reviewAffected(deps, ops(), first, id, { outcome: "CONTACTED" });
    expect((await failure(actOnStop(deps, ops(), first, { action: "close", reason: REASON }))).details).toMatchObject({ reason: "NOT_CLEARED" });
    await actOnStop(deps, ops(), first, { action: "clear", note: REASON });
    expect((await failure(actOnStop(deps, ops(), first, { action: "close", reason: REASON }))).details).toMatchObject({ reason: "COSIGN_REQUIRED" });
    const half = await actOnStop(deps, admin(), first, { action: "close", reason: REASON });
    expect(half).toMatchObject({ status: "SUSPENDED", stops: [{ id: second }] });
    expect((await failure(actOnStore(deps, admin(), STORE, { action: "reinstate", expected_version: half.version, reason: REASON }))).details).toMatchObject({ reason: "SAFETY_STOP" });

    for (const o of (await listAffected(deps, ops(), second, null)).orders) await reviewAffected(deps, ops(), second, o.id, { outcome: "NOT_AFFECTED", note: "Different drink" });
    await actOnStop(deps, admin(), second, { action: "clear", note: REASON });
    expect(await actOnStop(deps, ops(), second, { action: "close", reason: REASON })).toMatchObject({ status: "LIVE", stops: [], pause_reason: null });
    expect((await failure(actOnStop(deps, ops(), second, { action: "close", reason: REASON }))).code).toBe("INVALID_TRANSITION");
    expect((await db.owner.query("SELECT action FROM audit_log WHERE action LIKE 'store.stop.%' AND target_id = $1", [STORE])).rows.map((r) => r.action)).toEqual(expect.arrayContaining(["store.stop.start", "store.stop.clear", "store.stop.close"]));
  });

  it("a store suspended for another reason stays suspended when its stop is lifted, and one with an open checklist too", async () => {
    const before = await getAdminStore(deps, ops(), STORE);
    await actOnStore(deps, ops(), STORE, { action: "suspend", expected_version: before.version, reason: "Unpaid invoices for months", cause: "OTHER" });
    const s = await startStop(deps, ops(), STORE, { note: NOTE, hours_back: 0 }, `other-${++n}-key`);
    const id = s.stops[0]?.id ?? "";
    await actOnStop(deps, ops(), id, { action: "clear", note: REASON });
    expect(await actOnStop(deps, admin(), id, { action: "close", reason: REASON })).toMatchObject({ status: "SUSPENDED", stops: [], pause_reason: null });
  });

  it("lifting asks both people for a fresh sign-in", async () => {
    const s = await startStop(deps, ops(), STORE, { note: NOTE, hours_back: 0 }, `fresh-${++n}`);
    const id = s.stops[0]?.id ?? "";
    const old = (a: AdminActor): AdminActor => ({ ...a, recentAuthAt: new Date(h.clock.now().getTime() - 6 * 60_000) });
    expect((await failure(actOnStop(deps, old(ops()), id, { action: "clear", note: REASON }))).code).toBe("STEP_UP_REQUIRED");
    await actOnStop(deps, ops(), id, { action: "clear", note: REASON });
    expect((await failure(actOnStop(deps, old(admin()), id, { action: "close", reason: REASON }))).code).toBe("STEP_UP_REQUIRED");
    expect((await one("SELECT closed_at FROM safety_incidents WHERE id = $1", [id])).closed_at).toBeNull();
  });

  it("the first person no longer counts once their role is taken away; someone else can say it instead", async () => {
    const s = await startStop(deps, ops(), STORE, { note: NOTE, hours_back: 0 }, `left-${++n}-key`);
    const id = s.stops[0]?.id ?? "";
    await actOnStop(deps, ops(), id, { action: "clear", note: REASON });
    await db.owner.query("UPDATE platform_roles SET revoked_at = now() WHERE user_id = $1", [ops().userId]);
    try {
      expect((await getAdminStore(deps, admin(), STORE)).stops.find((x) => x.id === id)?.cleared).toBeNull(); // so the page offers "it is safe" again
      expect((await failure(actOnStop(deps, admin(), id, { action: "close", reason: REASON }))).details).toMatchObject({ reason: "NOT_CLEARED" });
      await actOnStop(deps, admin(), id, { action: "clear", note: REASON });
      expect((await failure(actOnStop(deps, admin(), id, { action: "close", reason: REASON }))).details).toMatchObject({ reason: "COSIGN_REQUIRED" });
    } finally {
      await db.owner.query("UPDATE platform_roles SET revoked_at = NULL WHERE user_id = $1", [ops().userId]);
    }
  });

  describe("a store that was paused before", () => {
    const pausedUntil = "2027-06-01T12:00:00.000Z";
    const pause = (reason: string, until: string | null) => db.owner.query("UPDATE stores SET status = 'PAUSED', pause_reason = $2, paused_until = $3, version = version + 1 WHERE id = $1", [STORE, reason, until]);
    const begin = async () => { h.clock.advance(1000); return (await startStop(deps, ops(), STORE, { note: NOTE, hours_back: 0 }, `paused-${++n}`)).stops.at(-1)?.id ?? ""; }; // listed by time
    const now = () => one("SELECT status, pause_reason, paused_until FROM stores WHERE id = $1", [STORE]);
    beforeEach(allGreen);

    it("goes back to that pause with its own reason and end, also after a second stop", async () => {
      await pause("ADMIN", pausedUntil);
      const first = await begin();
      const second = await begin();
      expect((await db.owner.query("SELECT store_before FROM safety_incidents")).rows).toEqual([{ store_before: "PAUSED" }, { store_before: "PAUSED" }]);
      expect(await lift(first)).toMatchObject({ status: "SUSPENDED" });
      expect(await lift(second)).toMatchObject({ status: "PAUSED", pause_reason: "ADMIN" });
      expect((await now()).paused_until.toISOString()).toBe(pausedUntil);
      expect((await one("SELECT payload->>'template' AS t FROM outbox WHERE topic = 'merchant.notify' ORDER BY id DESC LIMIT 1")).t).toBe("store.stop_lifted_paused");
    });

    it("a lost reason becomes MANUAL, so the restaurant reopens itself", async () => {
      await pause("MISSED_ORDERS", null);
      const id = await begin();
      await db.owner.query("UPDATE stores SET version = version + 1 WHERE id = $1", [STORE]);
      await db.owner.query("ALTER TABLE audit_log DISABLE TRIGGER USER");
      await db.owner.query("DELETE FROM audit_log WHERE action = 'store.stop.open'");
      await db.owner.query("ALTER TABLE audit_log ENABLE TRIGGER USER");
      await lift(id);
      expect(await now()).toEqual({ status: "PAUSED", pause_reason: "MANUAL", paused_until: null });
      expect(await resumeStore(board, manager, STORE)).toMatchObject({ status: "LIVE" });
    });

    it("lifted while a check is still red, it stays off, and reinstating brings the pause back", async () => {
      await pause("MANUAL", null);
      const id = await begin();
      await db.owner.query("UPDATE stores SET phone_verified_at = NULL, version = version + 1 WHERE id = $1", [STORE]);
      const off = await lift(id);
      expect(off).toMatchObject({ status: "SUSPENDED", stops: [], blockers: ["PHONE"] });
      await db.owner.query("UPDATE stores SET phone_verified_at = now(), version = version + 1 WHERE id = $1", [STORE]);
      expect(await actOnStore(deps, admin(), STORE, { action: "reinstate", expected_version: off.version + 1, reason: REASON })).toMatchObject({ status: "PAUSED", pause_reason: "MANUAL" });
    });
  });

  it("the list has no upper limit: every page follows the one before", async () => {
    const o = await placed();
    await accept(o);
    await drain(h);
    const copies = 120;
    for (let i = 0; i < copies; i++) await copyOrder(o.id, i);
    const s = await startStop(deps, ops(), STORE, { note: NOTE, hours_back: 1 }, `pages-${++n}-key`);
    const seen = new Set<string>();
    let after: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof listAffected>> = await listAffected(deps, ops(), s.stops[0]?.id ?? "", after);
      for (const x of page.orders) { expect(seen.has(x.id)).toBe(false); seen.add(x.id); }
      after = page.next;
    } while (after);
    expect(seen.size).toBe(s.stops[0]?.affected);
    expect(seen.size).toBeGreaterThan(copies);
  });
});

/** Another finished order like this one. Carts, quotes and checkouts are one per order, so they are copied with it. */
async function copyOrder(id: string, i: number): Promise<void> {
  const q = db.owner;
  const copy = async (table: string, from: string, change: Record<string, unknown>): Promise<string> => {
    const next = crypto.randomUUID();
    await q.query(`INSERT INTO ${table} SELECT (jsonb_populate_record(t, $2::jsonb)).* FROM ${table} t WHERE t.id = $1`, [from, JSON.stringify({ id: next, ...change })]);
    return next;
  };
  const o = await one("SELECT cart_id, quote_id, checkout_id, placed_at FROM orders WHERE id = $1", [id]);
  const cart = await copy("carts", o.cart_id, { guest_token_hash: null });
  const quote = await copy("quotes", o.quote_id, { cart_id: cart });
  const checkout = await copy("checkouts", o.checkout_id, { cart_id: cart, quote_id: quote, stripe_checkout_session_id: null, stripe_payment_intent_id: null });
  await copy("orders", id, { cart_id: cart, quote_id: quote, checkout_id: checkout, short_code: `T${i}`, placed_at: o.placed_at });
}
