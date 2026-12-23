// What DJL Order does with orders when nobody presses a button (DLV-003, DLV-021, EC-142, ADM-010, EC-044/074/075), on real
// Postgres + RLS with the mock provider.
import {
  acceptOrder, closeClearedExceptions, countingCalls, finishOrders, flagLateOrders, inSystemTx, markReady, openException, payCheckout,
  stopCheckoutsWhenDown, warnExpiringHolds, type MerchantActor,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestDeliveryReadyToPay, guestReadyToPay, harness, orderFor, seedIds, type Harness, type PaidCheckout } from "./paymentsFlow.fixture.ts";

const owner: MerchantActor = { userId: "00000000-0000-7000-8000-000000000003", merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: () => "OWNER" };
const MIN = 60_000;

let db: TestDb;
let h: Harness;
let n = 700;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
});
afterAll(async () => { await db.dispose(); });

interface Row {
  fulfillment_status: string; late_minutes: number | null; late_attribution: string | null; exception_status: string; payment_status: string; refund_status: string; version: number;
}
const row = async (id: string) => (await db.owner.query<Row>(
  "SELECT fulfillment_status, late_minutes, late_attribution, exception_status, payment_status, refund_status, version FROM orders WHERE id = $1", [id])).rows[0];
const versionOf = async (id: string) => (await row(id))?.version ?? 0;
const count = async (sql: string, args: unknown[]) => Number((await db.owner.query<{ n: string }>(`SELECT count(*) AS n FROM ${sql}`, args)).rows[0]?.n);

async function placed(kind: "PICKUP" | "DELIVERY" = "PICKUP"): Promise<string> {
  n += 1;
  const c: PaidCheckout = kind === "PICKUP" ? await guestReadyToPay(h, n) : await guestDeliveryReadyToPay(h, n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const order = await orderFor(db.owner, c.checkoutId);
  if (!order) throw new Error("no order");
  return order.id;
}
async function accepted(kind: "PICKUP" | "DELIVERY" = "PICKUP"): Promise<string> {
  const id = await placed(kind);
  await acceptOrder(h.deps, owner, { orderId: id, expectedVersion: await versionOf(id), prepMinutes: 20 });
  await drain(h);
  return id;
}

describe("orders that end by themselves", () => {
  it("DLV-003 EC-142: a pickup nobody collected closes an hour after it was ready, and no money moves", async () => {
    const id = await accepted();
    await markReady(h.deps, owner, { orderId: id, expectedVersion: await versionOf(id) });
    h.clock.advance(59 * MIN);
    await finishOrders(h.sys);
    expect((await row(id))?.fulfillment_status).toBe("READY");
    h.clock.advance(2 * MIN);
    await finishOrders(h.sys);
    expect(await row(id)).toMatchObject({ fulfillment_status: "COMPLETED", payment_status: "CAPTURED", refund_status: "NONE", late_minutes: 0, late_attribution: null });
    expect(await count("order_events WHERE order_id = $1 AND type = 'order.no_show'", [id])).toBe(1);
    expect((await finishOrders(h.sys)).changed).toBe(0);
  });
  it("DLV-021: a delivery closes 30 minutes after the door and gets its lateness, once", async () => {
    const id = await accepted("DELIVERY");
    await db.owner.query(
      `UPDATE orders SET fulfillment_status = 'DELIVERED', ready_at = promised_ready_at + interval '12 minutes', delivered_at = promised_dropoff_at + interval '12 minutes', version = version + 1 WHERE id = $1`, [id]);
    await db.owner.query(
      `INSERT INTO deliveries (id, order_id, attempt, provider, external_delivery_id, status, arrived_pickup_at, picked_up_at, delivered_at)
       SELECT gen_random_uuid(), id, 9, 'MOCK', id::text || '-9', 'DELIVERED', promised_ready_at, promised_ready_at + interval '13 minutes', delivered_at FROM orders WHERE id = $1`, [id]);
    h.clock.advance(120 * MIN);
    await finishOrders(h.sys);
    expect(await row(id)).toMatchObject({ fulfillment_status: "COMPLETED", late_minutes: 12, late_attribution: "MERCHANT" });
  });
});

describe("late orders and items that close themselves", () => {
  it("LATE_ORDER: raised once 15 minutes after the promise, the customer is told once, and it closes when the food is ready (ADM-010)", async () => {
    const id = await accepted();
    h.clock.advance(34 * MIN);
    await flagLateOrders(h.sys);
    expect((await row(id))?.exception_status).toBe("CLEAR");
    h.clock.advance(2 * MIN);
    await flagLateOrders(h.sys);
    await flagLateOrders(h.sys);
    expect((await row(id))?.exception_status).toBe("OPEN");
    expect(await count("order_exceptions WHERE order_id = $1 AND type = 'LATE_ORDER'", [id])).toBe(1);
    expect(await count("outbox WHERE aggregate_id = $1 AND effect_key LIKE '%order.delayed.2'", [id])).toBe(1);
    await closeClearedExceptions(h.sys);
    expect((await row(id))?.exception_status).toBe("OPEN");
    await markReady(h.deps, owner, { orderId: id, expectedVersion: await versionOf(id) });
    await closeClearedExceptions(h.sys);
    expect((await row(id))?.exception_status).toBe("CLEAR");
    const x = await db.owner.query("SELECT status, resolution_code, resolved_by_kind FROM order_exceptions WHERE order_id = $1", [id]);
    expect(x.rows).toEqual([{ status: "RESOLVED", resolution_code: "AUTO_CLEARED", resolved_by_kind: "SYSTEM" }]);
    await flagLateOrders(h.sys);
    expect(await count("order_exceptions WHERE order_id = $1", [id])).toBe(1);
  });
  it("ADM-010: an unknown payment closes once the charge is settled; a person's own cases stay open", async () => {
    const id = await accepted();
    const now = h.clock.now();
    await inSystemTx(h.sys.pool, async (tx) => {
      await openException(tx, { orderId: id, storeId: seedIds.bobaLab, type: "PAYMENT_UNKNOWN", severity: "P1", slaMinutes: 15, details: {}, now });
      await openException(tx, { orderId: id, storeId: seedIds.bobaLab, type: "ALLERGY_REPORT", severity: "P0", slaMinutes: 5, details: {}, now });
    });
    await closeClearedExceptions(h.sys);
    const { rows } = await db.owner.query("SELECT type, status FROM order_exceptions WHERE order_id = $1 ORDER BY type", [id]);
    expect(rows).toEqual([{ type: "ALLERGY_REPORT", status: "OPEN" }, { type: "PAYMENT_UNKNOWN", status: "RESOLVED" }]);
    expect((await row(id))?.exception_status).toBe("OPEN");
  });
});

describe("money warnings", () => {
  it("EC-074: two bad minutes turn new checkouts off and email staff; one bad minute doesn't", async () => {
    const minute = (ago: number) => new Date(Math.floor(h.clock.now().getTime() / MIN) * MIN - ago * MIN);
    const add = (ago: number, ok: number, failed: number) => db.owner.query(
      "INSERT INTO provider_minutes (provider, minute, ok, failed) VALUES ('mock', $1, $2, $3) ON CONFLICT (provider, minute) DO UPDATE SET ok = EXCLUDED.ok, failed = EXCLUDED.failed", [minute(ago), ok, failed]);
    const enabled = async () => (await db.owner.query<{ enabled: boolean }>("SELECT enabled FROM capabilities WHERE key = 'payments.new_checkouts' AND scope_kind = 'GLOBAL'")).rows[0]?.enabled;
    await add(2, 20, 0);
    await add(1, 5, 15);
    await stopCheckoutsWhenDown(h.sys);
    expect(await enabled()).toBe(true);
    await add(2, 5, 5);
    const pending = await guestReadyToPay(h, 990);
    expect((await stopCheckoutsWhenDown(h.sys)).changed).toBe(1);
    expect(await enabled()).toBe(false);
    expect((await stopCheckoutsWhenDown(h.sys)).changed).toBe(0);
    expect(await count("outbox WHERE topic = 'admin.alert' AND payload->>'template' = 'admin.payments_down'", [])).toBe(1);
    await expect(payCheckout(h.deps, pending.actor, pending.checkoutId)).rejects.toMatchObject({ code: "ORDERING_PAUSED" });
    await db.owner.query("UPDATE capabilities SET enabled = true, changed_by = '00000000-0000-7000-8000-000000000005' WHERE key = 'payments.new_checkouts'");
  });
  it("EC-074: a declined card is an answer, a timeout is not; the API role can only add to the count", async () => {
    const seen: boolean[] = [];
    const calls = countingCalls({
      ok: async () => 1,
      declined: async () => { throw Object.assign(new Error("x"), { name: "PaymentsProviderError", kind: "DECLINED" }); },
      timeout: async () => { throw Object.assign(new Error("x"), { name: "PaymentsProviderError", kind: "UNKNOWN_OUTCOME" }); },
      repeated: async () => { throw Object.assign(new Error("x"), { name: "PaymentsProviderError", kind: "UNKNOWN_OUTCOME", providerCode: "idempotency_error" }); },
    }, (failed) => seen.push(failed));
    await calls.ok();
    await calls.declined().catch(() => undefined);
    await calls.timeout().catch(() => undefined);
    await calls.repeated().catch(() => undefined); // pressing Pay many times at once is not an outage
    expect(seen).toEqual([false, false, true, false]);
    await h.deps.pool.query("SELECT provider_call_note('mock', true)");
    await expect(h.deps.pool.query("SELECT * FROM provider_minutes")).rejects.toMatchObject({ code: "42501" });
  });
  it("EC-075: staff are told once when a hold ends within a day", async () => {
    await placed();
    expect((await warnExpiringHolds(h.sys)).changed).toBe(0);
    h.clock.advance(5.1 * 24 * 60 * MIN);
    expect((await warnExpiringHolds(h.sys)).changed).toBe(1);
    expect((await warnExpiringHolds(h.sys)).changed).toBe(0);
  });
});
