// What happens after a food-safety stop (EC-243): the hour to collect, "running late", and a store whose checklist is still red.
import {
  acceptOrder, cancelApproved, closeClearedExceptions, finishOrders, flagLateOrders, inSystemTx, markReady, queueCancel, startStop, actOnStop, type AdminDeps, type BoardDeps, type MerchantActor,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";
import { liftSteps, NOTE, REASON, staffOf } from "./safetyStop.fixture.ts";

const STORE = seedIds.bobaLab;
const staff: MerchantActor = { userId: "00000000-0000-7000-8000-000000000004", merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: (s) => (s === STORE ? "STAFF" : null) };
let db: TestDb;
let h: Harness;
let deps: AdminDeps;
let board: BoardDeps;
let n = 7000;
let day = 0;
const { ops } = staffOf(() => h);
const { allGreen, letGoOn, lift, lookedAt } = liftSteps(() => ({ db, h, deps }));
const one = async (sql: string, args: unknown[] = []) => (await db.owner.query(sql, args)).rows[0];
const order = (id: string) => one("SELECT * FROM orders WHERE id = $1", [id]);
const failure = async (p: Promise<unknown>) => p.then(() => ({ details: {} as Record<string, unknown> }), (e: unknown) => e as { details: Record<string, unknown> });
const hourAgo = () => new Date(h.clock.now().getTime() - 3_600_000).toISOString();

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  deps = { ...h.sys, requireMfa: false };
  board = { pool: h.deps.pool, clock: h.clock };
  h.handlers["order.cancel_approved"] = (row) => cancelApproved(h.sys, row);
});
afterAll(async () => { await db.dispose(); });
beforeEach(async () => { // noon of a new day, the kitchen is empty and the store sells
  await db.owner.query("UPDATE orders SET fulfillment_status = 'COMPLETED', completed_at = now(), version = version + 1 WHERE fulfillment_status IN ('ACCEPTED', 'PREPARING', 'READY')");
  h.clock.set(new Date(Date.parse("2027-01-15T17:00:00Z") + ++day * 86_400_000).toISOString());
  await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1", [STORE]);
});

async function placed(): Promise<{ id: string; version: number }> {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  return { id: o.id, version: (await order(o.id)).version };
}
const accept = (o: { id: string; version: number }) => acceptOrder(board, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });

it("the hour to collect starts at the lift, not when the food was first ready; an order staff refunded is decided", async () => {
  const [kept, refunded] = [await placed(), await placed()];
  for (const o of [kept, refunded]) await accept(o);
  await drain(h);
  await markReady(board, staff, { orderId: kept.id, expectedVersion: (await order(kept.id)).version });
  const s = await startStop(deps, ops(), STORE, { note: NOTE, orders_since: hourAgo() }, `hours-${++n}`);
  const id = s.stops[0]?.id ?? "";
  await lookedAt(id);
  // The worker hasn't opened the items yet, and the stop still can't slip away.
  expect((await failure(actOnStop(deps, ops(), id, { action: "clear", note: REASON }))).details).toMatchObject({ reason: "ORDERS_WAITING", left: 2 });
  await drain(h);
  h.clock.advance(5 * 3_600_000);
  await letGoOn(kept.id);
  await inSystemTx(h.sys.pool, (tx) => queueCancel(tx, { orderId: refunded.id, why: "SUPPORT", by: { kind: "ADMIN", id: ops().userId }, now: h.clock.now() }));
  await drain(h);
  await closeClearedExceptions(h.sys);
  expect((await one("SELECT status FROM order_exceptions WHERE order_id = $1 AND type = 'SAFETY_STOP'", [refunded.id])).status).toBe("RESOLVED");
  await lift(id);
  await finishOrders(h.sys);
  h.clock.advance(59 * 60_000);
  await finishOrders(h.sys);
  expect((await order(kept.id)).fulfillment_status).toBe("READY");
  h.clock.advance(2 * 60_000);
  await finishOrders(h.sys);
  expect((await order(kept.id)).fulfillment_status).toBe("COMPLETED");
});

it("nobody hears 'running late' during a stop, nor for the time it took", async () => {
  const o = await placed();
  await accept(o); // 15 minutes
  await drain(h);
  h.clock.advance(5 * 60_000);
  const id = (await startStop(deps, ops(), STORE, { note: NOTE, orders_since: hourAgo() }, `late-${++n}`)).stops[0]?.id ?? "";
  await drain(h);
  const late = () => one("SELECT count(*)::int AS n FROM order_exceptions WHERE order_id = $1 AND type = 'LATE_ORDER'", [o.id]).then((r) => r.n as number);
  h.clock.advance(60 * 60_000);
  const overlap = (await startStop(deps, ops(), STORE, { note: NOTE, orders_since: h.clock.now().toISOString() }, `late-${++n}`)).stops.at(-1)?.id ?? "";
  h.clock.advance(60 * 60_000);
  await flagLateOrders(h.sys);
  expect(await late()).toBe(0);
  await letGoOn(o.id);
  for (const x of [id, overlap]) { await lookedAt(x); }
  await db.owner.query("UPDATE order_exceptions SET status = 'RESOLVED', resolved_at = $2, version = version + 1 WHERE order_id = $1", [o.id, h.clock.now()]);
  await lift(id);
  await lift(overlap);
  await flagLateOrders(h.sys);
  expect(await late()).toBe(0);
  h.clock.advance(24 * 60_000); // 5 before the stop and 24 after it: 14 past the 15 promised
  await flagLateOrders(h.sys);
  expect(await late()).toBe(0);
  h.clock.advance(2 * 60_000);
  await flagLateOrders(h.sys);
  expect(await late()).toBe(1);
  expect((await one("SELECT details->>'minutes_late' AS m FROM order_exceptions WHERE order_id = $1 AND type = 'LATE_ORDER'", [o.id])).m).toBe("16"); // the two hours don't count
});

it("lifted while the licence is out: the owner hears what is missing, and the person who closed it sees it", async () => {
  await allGreen();
  const id = (await startStop(deps, ops(), STORE, { note: NOTE, orders_since: h.clock.now().toISOString() }, `blocked-${++n}`)).stops[0]?.id ?? "";
  await db.owner.query("UPDATE store_permits SET expires_on = '2027-01-01' WHERE store_id = $1 AND kind = 'FOOD_PREMISES'", [STORE]);
  try {
    expect(await lift(id)).toMatchObject({ status: "SUSPENDED", stops: [], blockers: ["FOOD_PERMIT"] });
    expect(await one("SELECT payload FROM outbox WHERE topic = 'merchant.notify' AND effect_key = $1", [`store.stop_lifted_blocked:${id}`])).toMatchObject({ payload: { template: "store.stop_lifted_blocked", blockers: ["FOOD_PERMIT"] } });
  } finally { await db.owner.query("UPDATE store_permits SET expires_on = '2035-12-31' WHERE store_id = $1", [STORE]); }
});
