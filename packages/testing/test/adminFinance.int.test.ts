// The Finance page (09 §7, ADM-014) and the nightly look at the fees we gave back (04 §11).
import { acceptOrder, readAdminFinance, reconcileFeesForDay, reconcileRefundedFees, resolveFinanceItem, type AdminActor, type AdminDeps, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, type Harness } from "./paymentsFlow.fixture.ts";

const owner: MerchantActor = { userId: "00000000-0000-7000-8000-000000000003", merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: () => "OWNER" };
let db: TestDb;
let h: Harness;
let deps: AdminDeps & { env: string };
let staffId = "";
const actor = (role: AdminActor["role"], fresh = true): AdminActor => ({ userId: staffId, role, requestId: "req_test", ip: null, recentAuthAt: fresh ? h.clock.now() : null });
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  deps = { ...h.sys, requireMfa: false, env: "ci" };
  staffId = (await db.owner.query("SELECT user_id FROM platform_roles WHERE role = 'ADMIN' LIMIT 1")).rows[0].user_id;
});
afterAll(async () => { await db.dispose(); });

let n = 1300;
async function charged(): Promise<{ id: string; pi: string; fee: number; captured: number }> {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const id = (await orderFor(db.owner, c.checkoutId))?.id ?? "";
  await acceptOrder(h.deps, owner, { orderId: id, expectedVersion: (await db.owner.query("SELECT version FROM orders WHERE id = $1", [id])).rows[0].version, prepMinutes: 10 });
  await drain(h);
  const p = (await db.owner.query("SELECT payment_intent_id AS pi, application_fee_cents::int AS fee, amount_captured_cents::int AS captured FROM payments WHERE order_id = $1", [id])).rows[0];
  return { id, ...p };
}

describe("the Finance page", () => {
  it("adds up what we earned per Toronto day, and the total is the sum of the days", async () => {
    h.clock.set("2027-02-10T03:30:00Z"); // 22:30 on the 9th in Toronto
    await db.owner.query("INSERT INTO store_hours (store_id, weekday, opens_at, closes_at) SELECT id, d, '00:00', '00:00' FROM stores, generate_series(1, 7) d WHERE slug = 'boba-lab-king' ON CONFLICT DO NOTHING");
    const a = await charged();
    h.clock.set("2027-02-10T17:00:00Z");
    const b = await charged();
    const f = await readAdminFinance(deps, actor("FINANCE"), "7");
    expect(f.days.map((d) => [d.day, d.orders, d.fee_cents, d.sales_cents])).toEqual([["2027-02-10", 1, b.fee, b.captured], ["2027-02-09", 1, a.fee, a.captured]]);
    expect(f.total).toMatchObject({ orders: 2, fee_cents: a.fee + b.fee, left_cents: a.fee + b.fee, couriers_cents: 0, credits_cents: 0 });
    h.clock.set("2027-02-16T17:00:00Z");
    expect((await readAdminFinance(deps, actor("ADMIN"), "7")).days.map((d) => d.day)).toEqual(["2027-02-10"]); // today and six days before
  });

  it("is for FINANCE and ADMIN, and closing a difference needs a fresh code, happens once and is audited", async () => {
    for (const role of ["SUPPORT", "OPS"] as const) await expect(readAdminFinance(deps, actor(role), "30")).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    const o = await charged();
    await db.owner.query("BEGIN");
    await db.owner.query("SET LOCAL session_replication_role = replica"); // the fee can't be changed (01 §3.2): make a row that drifted
    await db.owner.query("UPDATE payments SET application_fee_cents = application_fee_cents + 1 WHERE order_id = $1", [o.id]);
    await db.owner.query("COMMIT");
    await reconcileFeesForDay(h.sys, h.clock.now());
    const [item] = (await readAdminFinance(deps, actor("FINANCE"), "7")).open;
    expect(item).toMatchObject({ kind: "APP_FEE_MISMATCH", order_id: o.id, expected_cents: o.fee + 1, actual_cents: o.fee });
    const close = (a: AdminActor, seen = o.fee + 1) => resolveFinanceItem(deps, a, item?.id ?? "", { code: "WRITE_OFF", reason: "One cent", expected_cents: seen, actual_cents: o.fee });
    await expect(close(actor("OPS"))).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(close(actor("FINANCE", false))).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    await expect(close(actor("FINANCE"), o.fee)).rejects.toMatchObject({ details: { reason: "CHANGED" } });
    const join = "INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ($1, $2, 'STAFF')";
    await db.owner.query(join, [owner.merchantIds[0], staffId]);
    await expect(close(actor("FINANCE"))).rejects.toMatchObject({ details: { reason: "COSIGN_REQUIRED" } }); // their own restaurant
    await db.owner.query("DELETE FROM merchant_members WHERE merchant_id = $1 AND user_id = $2", [owner.merchantIds[0], staffId]);
    await close(actor("FINANCE"));
    await expect(close(actor("FINANCE"))).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    expect((await readAdminFinance(deps, actor("FINANCE"), "7")).open_count).toBe(0);
    expect((await db.owner.query("SELECT after FROM audit_log WHERE action = 'finance.resolve'")).rows).toMatchObject([{ after: { status: "RESOLVED", code: "WRITE_OFF" } }]);
    await reconcileFeesForDay(h.sys, h.clock.now());
    expect((await readAdminFinance(deps, actor("FINANCE"), "7")).open_count).toBe(0); // it stays closed
  });
});

describe("fees given back", () => {
  it("finds one given back in Stripe's own dashboard, once, and is quiet about our own and about one still on its way", async () => {
    await db.owner.query("DELETE FROM reconciliation_items");
    const [outside, onItsWay] = [await charged(), await charged()];
    await reconcileRefundedFees(h.sys);
    expect((await db.owner.query("SELECT 1 FROM reconciliation_items WHERE kind = 'REFUND_UNMATCHED'")).rowCount).toBe(0);
    for (const [o, cents] of [[outside, 40], [onItsWay, 25]] as const) {
      const fee = (await h.mock.retrievePaymentIntent(o.pi, (await db.owner.query("SELECT stripe_account_id AS a FROM payments WHERE order_id = $1", [o.id])).rows[0].a)).applicationFeeId ?? "";
      await h.mock.refundApplicationFee({ applicationFeeId: fee, amountCents: cents, refundId: `r-${o.id}` }, `k-${o.id}`);
    }
    await db.owner.query(`INSERT INTO refunds (id, payment_id, order_id, amount_cents, allocation, refund_application_fee_cents, responsibility, reason, requested_by_kind, status, effect_key, created_at)
      SELECT gen_random_uuid(), p.id, p.order_id, 25, '{}', 25, 'PLATFORM', 'GOODWILL', 'SYSTEM', 'SUBMITTED', 'test-refund', $2 FROM payments p WHERE p.order_id = $1`, [onItsWay.id, h.clock.now()]);
    await reconcileRefundedFees(h.sys);
    h.clock.advance(86_400_000);
    await reconcileRefundedFees(h.sys);
    const { rows } = await db.owner.query("SELECT order_id, expected_cents::int AS ours, actual_cents::int AS theirs FROM reconciliation_items WHERE kind = 'REFUND_UNMATCHED'");
    expect(rows).toEqual([{ order_id: outside.id, ours: 0, theirs: 40 }]);
    // Explained, then more is given back: that is a new question. And a day Stripe doesn't answer for never hides the others.
    await db.owner.query("UPDATE reconciliation_items SET status = 'RESOLVED', resolution_code = 'TIMING'");
    await reconcileRefundedFees(h.sys);
    expect((await db.owner.query("SELECT status FROM reconciliation_items")).rows).toEqual([{ status: "RESOLVED" }]);
    const again = (await h.mock.retrievePaymentIntent(outside.pi, (await db.owner.query("SELECT stripe_account_id AS a FROM payments WHERE order_id = $1", [outside.id])).rows[0].a)).applicationFeeId ?? "";
    await h.mock.refundApplicationFee({ applicationFeeId: again, amountCents: 5, refundId: "more" }, "k-more");
    let asked = 0;
    const flaky = Object.assign(Object.create(h.mock) as typeof h.mock, { listApplicationFees: (range: { from: Date; to: Date }) => { asked += 1; if (asked === 1) throw new Error("no answer"); return h.mock.listApplicationFees(range); } });
    const report = await reconcileRefundedFees({ ...h.sys, payments: flaky });
    expect([asked, report.failed, report.changed]).toEqual([35, 1, 1]);
    expect((await db.owner.query("SELECT status, actual_cents::int AS theirs FROM reconciliation_items")).rows).toEqual([{ status: "OPEN", theirs: 45 }]);
  });
});
