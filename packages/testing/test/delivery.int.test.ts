// Courier dispatch on the mock provider (05 §4, M6 W5.1–5.2): only after capture, exactly once per attempt, unknown
// outcomes looked up by external id, monotonic status, re-dispatch on courier cancel, failure after pickup → support.
import type { MockDeliveryAdapter } from "@maple/adapters";
import { acceptOrder, checkInvariants, dispatchDelivery, playMockCourier, pollDeliveries, type DeliveryDeps, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestDeliveryReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const staff: MerchantActor = {
  userId: "00000000-0000-7000-8000-000000000004", merchantIds: ["00000000-0000-7000-8000-000000000100"],
  roleFor: (id) => (id === seedIds.bobaLab ? "STAFF" : null),
};
const MIN = 60_000;
let db: TestDb;
let h: Harness;
let courier: MockDeliveryAdapter;
let deps: DeliveryDeps;
let n = 700;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  courier = h.courier;
  deps = { pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.deps.piiKey, delivery: courier };
  h.handlers["delivery.create"] = (row) => dispatchDelivery(deps, row);
});
afterAll(async () => { await db.dispose(); });

/** A placed courier-delivery order, through the real flow: provisional quote → address on the page → pay → authorize. */
async function placedDelivery() {
  const checkout = await guestDeliveryReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(checkout.clientSecret, "authorize"));
  const o = await orderFor(db.owner, checkout.checkoutId);
  if (!o) throw new Error("no order");
  const { rows } = await db.owner.query("SELECT version FROM orders WHERE id = $1", [o.id]);
  return { id: o.id as string, version: rows[0].version as number };
}

async function accepted() {
  const o = await placedDelivery();
  await drain(h);
  await acceptOrder({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
  return o;
}

const attempts = async (orderId: string) =>
  (await db.owner.query("SELECT attempt, status, external_delivery_id FROM deliveries WHERE order_id = $1 ORDER BY attempt", [orderId])).rows;
const orderStatus = async (orderId: string) => (await db.owner.query("SELECT fulfillment_status FROM orders WHERE id = $1", [orderId])).rows[0].fulfillment_status;
async function poll() {
  h.clock.advance(5 * MIN);
  await pollDeliveries(deps);
  await drain(h);
}

describe("courier dispatch (05 §4)", () => {
  it("DLV: no courier before capture; after capture exactly one, with minimal data; pickup and drop-off move the order", async () => {
    const o = await placedDelivery();
    await drain(h);
    expect(await attempts(o.id)).toEqual([]); // PLACED, only authorized: never dispatch
    await acceptOrder({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: o.id, expectedVersion: o.version, prepMinutes: 15 });
    await drain(h);
    expect(await attempts(o.id)).toEqual([{ attempt: 1, status: "REQUESTED", external_delivery_id: `mpl-${o.id}-1` }]);
    const req = courier.created.find((r) => r.externalId === `mpl-${o.id}-1`);
    expect(req?.dropoff.line1).toBe("100 Queen's Park");
    expect(JSON.stringify(req)).not.toMatch(/@|user_id|example\.test/); // no email, no DJL Order ids (05 §4.2)
    expect(req?.dropoff.contactName).toMatch(/^\S+( \S\.)?$/);

    courier.advance(`mpl-${o.id}-1`, "PICKED_UP");
    await poll();
    expect(await orderStatus(o.id)).toBe("OUT_FOR_DELIVERY");
    courier.advance(`mpl-${o.id}-1`, "DELIVERED");
    await poll();
    expect(await orderStatus(o.id)).toBe("DELIVERED");
    const v = (await checkInvariants(db.owner, h.clock.now())).filter((x) => x.id === "INV-5" || x.id === "INV-7");
    expect(v).toEqual([]);
  });

  it("local demos: the simulated courier drives by itself, waiting at the restaurant until the food is ready", async () => {
    const o = await accepted();
    await drain(h);
    const step = async () => { h.clock.advance(20_000); await playMockCourier(deps, 20); return (await attempts(o.id))[0]?.status; };
    expect(await step()).toBe("ASSIGNED");
    expect(await step()).toBe("AT_PICKUP");
    expect(await step()).toBe("AT_PICKUP"); // still cooking
    await db.owner.query("UPDATE orders SET fulfillment_status = 'READY', version = version + 1 WHERE id = $1", [o.id]);
    expect(await step()).toBe("PICKED_UP");
    expect(await orderStatus(o.id)).toBe("OUT_FOR_DELIVERY");
    expect(await step()).toBe("AT_DROPOFF");
    expect(await step()).toBe("DELIVERED");
    expect(await orderStatus(o.id)).toBe("DELIVERED");
  });

  it("DLV: a timeout after create is looked up by external id — one courier, not two", async () => {
    courier.failNext("TIMEOUT_AFTER_CREATE");
    const o = await accepted();
    await drain(h);
    expect((await attempts(o.id))[0]?.status).toBe("UNKNOWN");
    h.clock.advance(2 * MIN); // outbox backoff
    await drain(h);
    expect(await attempts(o.id)).toEqual([{ attempt: 1, status: "REQUESTED", external_delivery_id: `mpl-${o.id}-1` }]);
    expect(courier.created.filter((r) => r.externalId.startsWith(`mpl-${o.id}`))).toHaveLength(1);
  });

  it("DLV: an attempt the outbox gave up on is still found by the poller — tracked, not lost (review M2)", async () => {
    courier.failNext("TIMEOUT_AFTER_CREATE");
    const o = await accepted();
    await drain(h);
    expect((await attempts(o.id))[0]?.status).toBe("UNKNOWN");
    await db.owner.query("UPDATE outbox SET status = 'DEAD' WHERE topic = 'delivery.create' AND aggregate_id = $1", [o.id]);
    courier.advance(`mpl-${o.id}-1`, "PICKED_UP");
    await poll();
    expect(await attempts(o.id)).toEqual([{ attempt: 1, status: "PICKED_UP", external_delivery_id: `mpl-${o.id}-1` }]);
    expect(await orderStatus(o.id)).toBe("OUT_FOR_DELIVERY");
    expect(courier.created.filter((r) => r.externalId.startsWith(`mpl-${o.id}`))).toHaveLength(1);
  });

  it("DLV: a timeout before create is proven absent, then created with the same key", async () => {
    courier.failNext("TIMEOUT_BEFORE_CREATE");
    const o = await accepted();
    await drain(h);
    h.clock.advance(2 * MIN);
    await drain(h);
    expect((await attempts(o.id)).map((a) => `${a.attempt}:${a.status}`)).toEqual(["1:REQUESTED"]);
    expect(courier.created.filter((r) => r.externalId === `mpl-${o.id}-1`)).toHaveLength(1);
  });

  it("EC-122: courier cancels before pickup → attempt 2 with a new key, never two active", async () => {
    const o = await accepted();
    await drain(h);
    courier.advance(`mpl-${o.id}-1`, "ASSIGNED");
    courier.advance(`mpl-${o.id}-1`, "CANCELED");
    await poll();
    expect((await attempts(o.id)).map((a) => `${a.attempt}:${a.status}`)).toEqual(["1:CANCELED", "2:REQUESTED"]);
    expect(await orderStatus(o.id)).toBe("ACCEPTED");
  });

  it("EC-123: returned after pickup → DELIVERY_FAILED and a support exception; stale updates never go backwards", async () => {
    const o = await accepted();
    await drain(h);
    courier.advance(`mpl-${o.id}-1`, "PICKED_UP");
    await poll();
    courier.advance(`mpl-${o.id}-1`, "ASSIGNED"); // late, out-of-order update
    await poll();
    expect((await attempts(o.id))[0]?.status).toBe("PICKED_UP");
    courier.advance(`mpl-${o.id}-1`, "RETURNED");
    await poll();
    expect(await orderStatus(o.id)).toBe("DELIVERY_FAILED");
    const ex = await db.owner.query("SELECT type FROM order_exceptions WHERE order_id = $1", [o.id]);
    expect(ex.rows.map((r) => r.type)).toContain("DELIVERY_FAILED");
  });

  it("a provider refusal opens DELIVERY_NO_COURIER instead of retrying", async () => {
    courier.failNext("REJECT");
    const o = await accepted();
    await drain(h);
    expect((await attempts(o.id)).map((a) => a.status)).toEqual(["FAILED"]);
    const ex = await db.owner.query("SELECT type FROM order_exceptions WHERE order_id = $1", [o.id]);
    expect(ex.rows.map((r) => r.type)).toEqual(["DELIVERY_NO_COURIER"]);
  });
});
