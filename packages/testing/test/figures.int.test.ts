// The restaurant's own figures (08 §3, §8; ADM-015) on real Postgres + RLS, from orders placed through the real flow.
import { acceptOrder, acceptWithChanges, issueStaffRefund, listStatementMonths, readPeriodFigures, readStatement, readTodayFigures, type AdminActor, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const STORE = seedIds.bobaLab;
const CHATIME = "00000000-0000-7000-8000-000000000100";
const as = (n: number, role: "OWNER" | "MANAGER" | "STAFF"): MerchantActor =>
  ({ userId: `00000000-0000-7000-8000-00000000000${n}`, merchantIds: [CHATIME], roleFor: (id) => (id === STORE ? role : null) });
const owner = as(3, "OWNER");
const stranger: MerchantActor = { userId: "00000000-0000-7000-8000-000000000001", merchantIds: [], roleFor: () => null };

let db: TestDb;
let h: Harness;
let changed = "";
const one = async (sql: string, args: unknown[] = []) => (await db.owner.query(sql, args)).rows[0];
const codeOf = async (p: Promise<unknown>) => p.then(() => "none", (e: unknown) => (e as { code?: string }).code ?? String(e));

async function placed(n: number, quantity = 2) {
  const c = await guestReadyToPay(h, n, quantity);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  return { id: o.id, version: (await one("SELECT version FROM orders WHERE id = $1", [o.id])).version as number, total: c.totalCents };
}

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  const a = await placed(2201);
  h.clock.advance(60_000);
  await acceptOrder(h.deps, owner, { orderId: a.id, expectedVersion: a.version, prepMinutes: 15 });
  await drain(h);
  const b = await placed(2202, 4);
  const line = (await one("SELECT id FROM order_items WHERE order_id = $1", [b.id])).id as string;
  await acceptWithChanges(h.deps, owner, { orderId: b.id, expectedVersion: b.version, prepMinutes: 15, removals: [{ orderItemId: line, quantity: 1 }] });
  await drain(h);
  changed = b.id;
  await placed(2203); // still waiting
});
afterAll(async () => { await db.dispose(); });

describe("restaurant figures", () => {
  it("accepting with changes records the fee that was really charged, whichever tells us first", async () => {
    const p = await one("SELECT p.application_fee_cents::int AS fee, p.amount_captured_cents::int AS captured, o.total_cents::int AS total, x.payload FROM payments p JOIN orders o ON o.id = p.order_id JOIN outbox x ON x.aggregate_id = o.id AND x.topic = 'payment.capture' WHERE o.id = $1", [changed]);
    expect(p.captured).toBe(p.total);
    expect(p.fee).toBe(p.payload.application_fee_cents);
    await expect(db.owner.query("UPDATE payments SET application_fee_cents = 0, version = version + 1 WHERE order_id = $1", [changed])).rejects.toThrow(/cannot be changed/);
  });

  it("Today counts this store's orders and hides money from staff", async () => {
    const t = await readTodayFigures(h.deps, owner, STORE);
    const paid = await one("SELECT sum(p.amount_captured_cents - p.application_fee_cents)::int AS net, sum(o.subtotal_cents)::int AS food FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.store_id = $1 AND p.amount_captured_cents > 0", [STORE]);
    expect(t.now).toMatchObject({ orders: 3, accepted: 2, decided: 2, food_cents: paid.food, net_cents: paid.net, refunds: 0, refunds_cents: 0 });
    expect(t.per_hour).toEqual([{ hour: 12, orders: 3 }]);
    expect(t.channels).toEqual({ chatgpt: 0, claude: 0, web: 3, other: 0 });
    expect(t.top_items).toEqual([{ name: expect.any(String), quantity: 5 }]); // 2 + (4 − 1); the waiting order doesn't count
    expect(t.accept_times).toHaveLength(2);
    const staff = await readTodayFigures(h.deps, as(4, "STAFF"), STORE);
    expect(staff.now).toMatchObject({ orders: 3, food_cents: null, net_cents: null, refunds_cents: null });
    expect(await codeOf(readTodayFigures(h.deps, stranger, STORE))).toBe("NOT_FOUND");
  });

  it("ADM-015: the statement's fee totals equal the fees taken less the fees returned, to the cent", async () => {
    const ops: AdminActor = { userId: "00000000-0000-7000-8000-000000000006", role: "OPS", requestId: "req_test", ip: "127.0.0.1", recentAuthAt: h.clock.now() };
    await issueStaffRefund({ ...h.sys, requireMfa: true }, ops, { orderId: changed, want: { amount_cents: 500 }, reason: "OTHER", fault: "PLATFORM", note: "our mistake on this order",
      expectedVersion: (await one("SELECT version FROM orders WHERE id = $1", [changed])).version });
    await drain(h);
    const before = await readPeriodFigures(h.deps, owner, STORE, "30D");
    expect(before).toMatchObject({ refunded_cents: 500, platform_fee_returned_cents: (await one("SELECT refund_application_fee_cents::int AS c FROM refunds WHERE order_id = $1", [changed])).c });
    expect(before.platform_fee_returned_cents).toBeGreaterThan(0);
    expect(before.net_cents).toBe(before.captured_cents - 500 - before.platform_fee_cents + before.platform_fee_returned_cents);
    const month = "2027-01";
    expect(await listStatementMonths(h.deps, owner, STORE)).toEqual({ months: [month], couriers: [] });
    const { csv, orders } = await readStatement(h.deps, owner, STORE, month);
    expect(orders).toBe(2);
    const rows = csv.replace("\uFEFF", "").trim().split("\r\n").map((r) => r.split(","));
    const col = (name: string) => rows[0]?.indexOf(name) ?? -1;
    const totals = rows.at(-1) ?? [];
    expect(rows.every((r) => r.length === rows[0]?.length)).toBe(true);
    const dollars = (c: number) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
    expect(totals[col("application_fee_total")]).toBe(dollars(before.platform_fee_cents));
    expect(totals[col("application_fee_refunded")]).toBe(dollars(before.platform_fee_returned_cents));
    expect(csv).not.toMatch(/Wei|example\.test|4165550199/);
    expect(rows[1]?.[col("maple_gst_hst_number")]).toBe(""); // DJL Order isn't registered yet
    const registered = await readStatement({ ...h.deps, gstHstNumber: "123456789RT0001" }, owner, STORE, month);
    expect(registered.csv.split("\r\n")[1]?.endsWith(",123456789RT0001")).toBe(true);
  });

  it("only managers and owners of the store may read finance", async () => {
    expect(await codeOf(readPeriodFigures(h.deps, as(4, "STAFF"), STORE, "7D"))).toBe("ROLE_NOT_ALLOWED");
    expect(await codeOf(readStatement(h.deps, stranger, STORE, "2027-01"))).toBe("NOT_FOUND");
    expect(await codeOf(readStatement(h.deps, owner, STORE, "2020-01"))).toBe("NOT_FOUND");
  });
});
