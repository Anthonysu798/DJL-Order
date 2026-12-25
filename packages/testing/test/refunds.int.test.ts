// Issuing refunds (specs/04 §7, 08 §2, 09 §1) on real Postgres + RLS and the mock payments adapter: who may give back how
// much, items refunded once, the second person, "can't make it", and DJL Order's fee.
import {
  acceptOrder, cancelApproved, cancelDelivery, cancelOrderByStaff, cannotFulfil, decideStaffRefund, dispatchDelivery, getMerchantRefunds, issueMerchantRefund,
  issueStaffRefund, previewMerchantRefund, previewStaffRefund, settlePayment, type AdminActor, type AdminDeps, type BoardDeps, type DeliveryDeps, type MerchantActor,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestDeliveryReadyToPay, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const CHATIME = "00000000-0000-7000-8000-000000000100";
const actorAs = (n: number, role: "OWNER" | "MANAGER" | "STAFF"): MerchantActor =>
  ({ userId: `00000000-0000-7000-8000-00000000000${n}`, merchantIds: [CHATIME], roleFor: (id) => (id === seedIds.bobaLab ? role : null) });
const owner = actorAs(4, "OWNER");
const manager = actorAs(8, "MANAGER");
const staff = actorAs(4, "STAFF");
const stranger: MerchantActor = { userId: "00000000-0000-7000-8000-000000000001", merchantIds: [], roleFor: () => null };

let db: TestDb;
let h: Harness;
let board: BoardDeps;
let admin: AdminDeps;
let n = 900;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  const courier: DeliveryDeps = { pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.sys.piiKey, delivery: h.courier };
  h.handlers["order.cancel_approved"] = (row) => cancelApproved(h.sys, row);
  h.handlers["delivery.create"] = (row) => dispatchDelivery(courier, row);
  h.handlers["delivery.cancel"] = (row) => cancelDelivery(courier, row);
  board = { pool: h.deps.pool, clock: h.clock };
  admin = { ...h.sys, requireMfa: true };
});
afterAll(async () => { await db.dispose(); });

const as = (role: AdminActor["role"], id: number): AdminActor =>
  ({ userId: `00000000-0000-7000-8000-00000000000${id}`, role, requestId: "req_test", ip: "127.0.0.1", recentAuthAt: h.clock.now() });
const now = () => h.clock.now();
const versionOf = async (id: string) => (await db.owner.query("SELECT version FROM orders WHERE id = $1", [id])).rows[0].version as number;
function first<T>(list: readonly T[]): T {
  if (list[0] === undefined) throw new Error("empty");
  return list[0];
}
const codeOf = async (p: Promise<unknown>) => p.then(() => "none", (e: unknown) => (e as { code?: string }).code ?? String(e));
const refundsOf = async (id: string) => (await db.owner.query("SELECT * FROM refunds WHERE order_id = $1 ORDER BY amount_cents DESC", [id])).rows;
const count = async (sql: string, args: unknown[]) => Number((await db.owner.query(sql, args)).rows[0].n);

/** An accepted, charged order of `cups` milk teas. */
async function charged(kind: "PICKUP" | "DELIVERY" = "PICKUP", cups = 2) {
  const c = kind === "PICKUP" ? await guestReadyToPay(h, ++n, cups) : await guestDeliveryReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  await acceptOrder(board, staff, { orderId: o.id, expectedVersion: await versionOf(o.id), prepMinutes: 15 });
  await drain(h);
  return { id: o.id, totalCents: c.totalCents };
}

const issue = async (who: MerchantActor, orderId: string, amount: number, recentAuthAt: Date | null = now()) =>
  issueMerchantRefund(board, who, { orderId, expectedVersion: await versionOf(orderId), want: { amount_cents: amount }, reason: "QUALITY", recentAuthAt });
const staffIssue = async (who: AdminActor, orderId: string, amount: number, fault: "PLATFORM" | "RESTAURANT" = "RESTAURANT") =>
  issueStaffRefund(admin, who, { orderId, expectedVersion: await versionOf(orderId), want: { amount_cents: amount }, reason: "OTHER", fault, note: "customer called about it" });

describe("a restaurant refunds its order (08 §9)", () => {
  it("chosen items: price plus tax to the cent, sent once, and DJL Order keeps its fee", async () => {
    const o = await charged();
    const before = await getMerchantRefunds(board, manager, o.id);
    const item = first(before.items);
    expect(before).toMatchObject({ blocked: null, charged_cents: o.totalCents, left_cents: o.totalCents, can_cancel: true });
    expect(item).toMatchObject({ quantity_left: 2 });
    const want = { lines: [{ order_item_id: item.order_item_id, quantity: 1 }] };
    const line = (await db.owner.query("SELECT line_subtotal_cents + line_tax_cents AS n FROM order_items WHERE order_id = $1", [o.id])).rows[0].n;
    const p = await previewMerchantRefund(board, manager, o.id, want);
    expect(Math.abs(p.amount_cents * 2 - Number(line))).toBeLessThanOrEqual(2);
    expect(await refundsOf(o.id)).toHaveLength(0); // a preview writes nothing
    const after = await issueMerchantRefund(board, manager, { orderId: o.id, expectedVersion: before.version, want, reason: "MISSING_ITEM", recentAuthAt: now() });
    expect(after.refunds[0]).toMatchObject({ amount_cents: p.amount_cents, status: "APPROVED", by: "RESTAURANT" });
    expect(after.items[0]).toMatchObject({ quantity_left: 1 });
    await drain(h);
    expect((await refundsOf(o.id))[0]).toMatchObject({ status: "SUCCEEDED", refund_application_fee_cents: "0", platform_credit_cents: "0" });
    expect(await count("SELECT count(*) AS n FROM outbox WHERE topic = 'appfee.refund' AND aggregate_id = $1", [o.id])).toBe(0);
    expect(await count("SELECT count(*) AS n FROM outbox WHERE topic = 'notify.send' AND aggregate_id = $1 AND payload->>'template' = 'refund.issued'", [o.id])).toBe(1);
    // both cups now: one was already refunded
    expect(await codeOf(issueMerchantRefund(board, manager, {
      orderId: o.id, expectedVersion: await versionOf(o.id), want: { lines: [{ order_item_id: item.order_item_id, quantity: 2 }] }, reason: "OTHER", recentAuthAt: now(),
    }))).toBe("REFUND_NOT_ALLOWED");
  });

  it("a double tap pays once", async () => {
    const o = await charged();
    const expectedVersion = await versionOf(o.id);
    const tap = () => codeOf(issueMerchantRefund(board, manager, { orderId: o.id, expectedVersion, want: { amount_cents: 100 }, reason: "LATE", recentAuthAt: now() }));
    expect((await Promise.all([tap(), tap()])).sort()).toEqual(["ORDER_CHANGED", "none"]);
    expect(await refundsOf(o.id)).toHaveLength(1);
  });

  it("limits: staff can't, a manager stops at $50 for the whole order, the owner goes to what was charged", async () => {
    const o = await charged("PICKUP", 16);
    expect(await codeOf(issue(staff, o.id, 100))).toBe("ROLE_NOT_ALLOWED");
    expect(await codeOf(issue(manager, o.id, 5001))).toBe("ROLE_NOT_ALLOWED");
    await issue(manager, o.id, 3000);
    expect((await previewMerchantRefund(board, manager, o.id, { amount_cents: 2001 })).decision).toBe("OWNER");
    expect(await codeOf(issue(manager, o.id, 2001))).toBe("ROLE_NOT_ALLOWED"); // splitting does not get under the limit
    await issue(owner, o.id, 2001);
    expect(await codeOf(issue(owner, o.id, o.totalCents - 5000))).toBe("REFUND_EXCEEDS_CAPTURED");
  });

  it("needs a fresh sign-in; another restaurant's order is not found", async () => {
    const o = await charged();
    expect(await codeOf(issue(owner, o.id, 100, new Date(now().getTime() - 11 * 60_000)))).toBe("STEP_UP_REQUIRED");
    expect(await codeOf(issue(owner, o.id, 100, null))).toBe("STEP_UP_REQUIRED");
    expect(await codeOf(issue(stranger, o.id, 100))).toBe("NOT_FOUND");
    expect(await codeOf(getMerchantRefunds(board, stranger, o.id))).toBe("NOT_FOUND");
  });
});

describe("staff refunds (09 §1)", () => {
  it("ADM-002: over the limit nothing is paid and a second person is asked; they can't approve their own", async () => {
    const o = await charged("PICKUP", 16);
    const support = as("SUPPORT", 7);
    const asked = await staffIssue(support, o.id, 6000);
    expect(asked.refunds[0]).toMatchObject({ status: "REQUESTED", mine: true, may_approve: false });
    await drain(h);
    expect(await count("SELECT count(*) AS n FROM outbox WHERE topic = 'payment.refund' AND aggregate_id = $1", [o.id])).toBe(0);
    const refundId = first(asked.refunds).refund_id;
    const decide = (who: AdminActor, approve = true) => decideStaffRefund(admin, who, { orderId: o.id, refundId, approve, note: "checked with the store" });
    expect(await codeOf(decide(support))).toBe("INVALID_TRANSITION");
    expect(await codeOf(staffIssue(support, o.id, 5500))).toBe("INVALID_TRANSITION"); // one waiting at a time
    await decide(as("OPS", 6));
    await drain(h);
    expect((await refundsOf(o.id))[0]).toMatchObject({ status: "SUCCEEDED", approved_by: as("OPS", 6).userId });
    expect(await codeOf(decide(as("OPS", 6)))).toBe("INVALID_TRANSITION"); // decided once
    expect(await count("SELECT count(*) AS n FROM audit_log WHERE target_id = $1 AND action IN ('refund.ask','refund.approve')", [o.id])).toBe(2);
  });

  it("09 §12: the same refund, decision or cancellation run a second time (its answer was lost, its key lapsed) pays nothing more", async () => {
    const o = await charged("PICKUP", 16);
    const version = await versionOf(o.id);
    const same = { orderId: o.id, want: { amount_cents: 500 }, reason: "OTHER", fault: "RESTAURANT", note: "customer called about it" } as const;
    await issueStaffRefund(admin, as("OPS", 6), { ...same, expectedVersion: version });
    expect(await codeOf(issueStaffRefund(admin, as("OPS", 6), { ...same, expectedVersion: version }))).toBe("REVISION_CONFLICT");
    await drain(h);
    const cancel = { orderId: o.id, expectedVersion: await versionOf(o.id), note: "customer asked us to cancel" };
    await cancelOrderByStaff(admin, as("OPS", 6), cancel);
    expect(await codeOf(cancelOrderByStaff(admin, as("OPS", 6), cancel))).toBe("REVISION_CONFLICT");
    await drain(h);
    const paid = await refundsOf(o.id);
    expect(paid.map((r) => Number(r.amount_cents)).sort((a, b) => a - b)).toEqual([500, o.totalCents - 500]);
    expect(await count("SELECT count(*) AS n FROM audit_log WHERE target_id = $1 AND action IN ('refund.issue','order.cancel')", [o.id])).toBe(2);
  });

  it("ADM-003: above $100 an ADMIN is one of the two; refusing pays nothing", async () => {
    const o = await charged("PICKUP", 16);
    const asked = await staffIssue(as("OPS", 6), o.id, 10001);
    const decide = (who: AdminActor, approve: boolean) => decideStaffRefund(admin, who, { orderId: o.id, refundId: first(asked.refunds).refund_id, approve, note: "not enough evidence" });
    expect(await codeOf(decide(as("SUPPORT", 7), true))).toBe("ROLE_NOT_ALLOWED");
    await decide(as("ADMIN", 5), false);
    await drain(h);
    expect((await refundsOf(o.id))[0]).toMatchObject({ status: "REJECTED", approved_by: null });
    expect((await staffIssue(as("OPS", 6), o.id, 100)).refunds.map((r) => r.status).sort()).toEqual(["APPROVED", "REJECTED"]); // a refused one doesn't count
  });

  it("DJL Order's fault: the fee goes back and the rest is recorded as owed to the restaurant", async () => {
    const o = await charged();
    const fee = Number((await db.owner.query("SELECT application_fee_cents AS n FROM payments WHERE order_id = $1", [o.id])).rows[0].n);
    const p = await previewStaffRefund(admin, as("OPS", 6), o.id, { amount_cents: fee + 200 }, "PLATFORM");
    expect(p).toMatchObject({ fee_returned_cents: fee, owed_to_restaurant_cents: 200, decision: "NOW" });
    await staffIssue(as("OPS", 6), o.id, fee + 200, "PLATFORM");
    await staffIssue(as("OPS", 6), o.id, 50, "PLATFORM");
    await drain(h);
    expect((await refundsOf(o.id)).map((r) => [Number(r.refund_application_fee_cents), Number(r.platform_credit_cents)])).toEqual([[fee, 200], [0, 50]]);
  });

  it("the database refuses to change what a refund was for, or to let a customer add one", async () => {
    const o = await charged();
    await staffIssue(as("OPS", 6), o.id, 100);
    await expect(db.owner.query("UPDATE refunds SET amount_cents = 1, version = version + 1 WHERE order_id = $1", [o.id])).rejects.toThrow(/cannot be changed/);
    await expect(h.deps.pool.query("UPDATE refunds SET status = 'SUCCEEDED', version = version + 1 WHERE order_id = $1", [o.id])).rejects.toThrow(/permission denied/);
  });
});

describe("EC-086: the restaurant can't make an accepted order (08 §4.4)", () => {
  it("cancels, gives back what is left and DJL Order's whole fee, and says so to the customer", async () => {
    const o = await charged();
    await issue(manager, o.id, 100);
    expect(await codeOf(cannotFulfil(board, staff, { orderId: o.id, expectedVersion: await versionOf(o.id), reason: "ITEM_UNAVAILABLE", recentAuthAt: now() }))).toBe("ROLE_NOT_ALLOWED");
    await cannotFulfil(board, manager, { orderId: o.id, expectedVersion: await versionOf(o.id), reason: "ITEM_UNAVAILABLE", recentAuthAt: now() });
    await drain(h);
    const row = (await db.owner.query("SELECT o.fulfillment_status, o.cancel_reason, o.refund_status, p.amount_refunded_cents, p.application_fee_cents FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.id = $1", [o.id])).rows[0];
    expect(row).toMatchObject({ fulfillment_status: "CANCELED", cancel_reason: "ITEM_UNAVAILABLE", refund_status: "FULL", amount_refunded_cents: String(o.totalCents) });
    const full = (await refundsOf(o.id))[0];
    expect(full).toMatchObject({ responsibility: "CANCELED", refund_application_fee_cents: row.application_fee_cents, amount_cents: String(o.totalCents - 100) });
    expect(await count("SELECT count(*) AS n FROM outbox WHERE aggregate_id = $1 AND payload->>'template' = 'order.canceled_by_restaurant'", [o.id])).toBe(1);
  });

  it("calls the courier off; once the food has left it can't be canceled", async () => {
    const o = await charged("DELIVERY");
    expect(h.courier.created.at(-1)?.externalId).toBe(`mpl-${o.id}-1`);
    await cancelOrderByStaff(admin, as("SUPPORT", 7), { orderId: o.id, expectedVersion: await versionOf(o.id), note: "customer can't be home" });
    await drain(h);
    expect((await db.owner.query("SELECT status FROM deliveries WHERE order_id = $1", [o.id])).rows).toEqual([{ status: "CANCELED" }]);
    expect((await h.courier.get(`mpl-${o.id}-1`))?.status).toBe("CANCELED");
    const gone = await charged("DELIVERY");
    await db.owner.query("UPDATE orders SET fulfillment_status = 'OUT_FOR_DELIVERY', version = version + 1 WHERE id = $1", [gone.id]);
    expect(await codeOf(cancelOrderByStaff(admin, as("OPS", 6), { orderId: gone.id, expectedVersion: await versionOf(gone.id), note: "customer can't be home" }))).toBe("INVALID_TRANSITION");
  });

  it("a courier who already has the food is work for a person", async () => {
    const o = await charged("DELIVERY");
    h.courier.advance(`mpl-${o.id}-1`, "PICKED_UP"); // not heard yet: the order still says accepted
    await cannotFulfil(board, manager, { orderId: o.id, expectedVersion: await versionOf(o.id), reason: "OTHER", recentAuthAt: now() });
    await drain(h);
    expect(await count("SELECT count(*) AS n FROM order_exceptions WHERE order_id = $1 AND type = 'DELIVERY_FAILED'", [o.id])).toBe(1);
  });
});

describe("payment results and refund screens at the same moment", () => {
  it("a payment result waits for the order before it touches the payment, so the two can't deadlock", async () => {
    const c = await guestReadyToPay(h, ++n, 1);
    await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
    const o = await orderFor(db.owner, c.checkoutId);
    if (!o) throw new Error("no order");
    await db.owner.query("BEGIN");
    await db.owner.query("SELECT 1 FROM orders WHERE id = $1 FOR UPDATE", [o.id]); // a refund screen being read
    const settling = settlePayment(h.sys, o.id, "CAPTURED", c.totalCents);
    await expect.poll(async () => count("SELECT count(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'", []), { timeout: 5_000 }).toBe(1);
    expect((await db.owner.query("SELECT 1 FROM payments WHERE order_id = $1 FOR UPDATE NOWAIT", [o.id])).rowCount).toBe(1);
    await db.owner.query("COMMIT");
    await settling;
    expect(await count("SELECT count(*) AS n FROM payments WHERE order_id = $1 AND status = 'CAPTURED'", [o.id])).toBe(1);
  });
});
