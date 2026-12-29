// What still has to happen when the first way fails: an order whose timer was lost, a payment that arrives after closing, a
// refund the bank finishes days later, a dispute about a payment nobody knows, a restaurant that left Stripe (01 §4, 04 §5–§8).
import { PaymentsProviderError, type MockStripeEvent, type RefundResult } from "@maple/adapters";
import { createRefund, expireOverdueOrders, inSystemTx, payCheckout, settlePendingRefunds } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { MINUTE_MS } from "@maple/domain";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_ACCOUNT, deliver, drain, guestReadyToPay, harness, orderFor, type Harness } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let h: Harness;
let n = 0;
beforeAll(async () => { db = await createTestDb(); await seedProfile(db.owner, "dev"); h = harness(db); });
// Each test on its own day at noon, so a clock moved in one never closes the restaurant in the next.
let day = 15;
beforeEach(() => { h.clock.set(`2027-01-${day++}T17:00:00Z`); });
afterEach(() => { vi.restoreAllMocks(); });
afterAll(async () => { await db.dispose(); });

const one = async (sql: string, args: unknown[] = []) => (await db.owner.query(sql, args)).rows[0];
async function placed() {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  return { ...c, orderId: o.id as string };
}
async function captured() {
  const o = await placed();
  await db.owner.query("UPDATE orders SET fulfillment_status = 'ACCEPTED', accepted_at = $2, version = version + 1 WHERE id = $1", [o.orderId, h.clock.now()]);
  await db.owner.query("UPDATE payments SET status = 'CAPTURE_PENDING', version = version + 1 WHERE order_id = $1", [o.orderId]);
  await db.owner.query("INSERT INTO outbox (topic, aggregate_id, effect_key, payload, available_at) VALUES ('payment.capture', $1::uuid, 'capture:' || $1::text, jsonb_build_object('order_id', $1::text), $2)", [o.orderId, h.clock.now()]);
  await drain(h);
  return o;
}
const event = (type: string, objectId: string, object: string) =>
  ({ id: `evt_${++n}_${type}`, object: "event", type, account: BOBA_ACCOUNT, livemode: false, created: 0, data: { object: { id: objectId, object } } }) as unknown as MockStripeEvent;

describe("an order nobody answered always ends", () => {
  it("INV-4: when its timer is lost, the sweep ends it, frees the card and tells the customer", async () => {
    const o = await placed();
    await db.owner.query("UPDATE outbox SET status = 'DEAD' WHERE effect_key = $1", [`deadline:${o.orderId}`]);
    expect(await expireOverdueOrders(h.sys)).toMatchObject({ checked: 0 }); // not before its time
    h.clock.advance(60 * MINUTE_MS);
    expect(await expireOverdueOrders(h.sys)).toMatchObject({ changed: 1, failed: 0 });
    await drain(h);
    expect(await orderFor(db.owner, o.checkoutId)).toMatchObject({ fulfillment_status: "EXPIRED", payment_status: "VOIDED" });
    expect(await one("SELECT 1 AS yes FROM outbox WHERE effect_key = $1", [`notify:${o.orderId}:order.expired`])).toBeTruthy();
    expect(await expireOverdueOrders(h.sys)).toMatchObject({ checked: 0 });
  });
});

describe("a payment that arrives when the doors are shut", () => {
  it("makes no order, frees the card and gives the cart back", async () => {
    h.clock.advance((9 * 60 + 30) * MINUTE_MS); // 21:30
    const c = await guestReadyToPay(h, ++n);
    h.clock.advance(33 * MINUTE_MS); // 22:03, and the payment page still takes a card
    await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
    expect(await orderFor(db.owner, c.checkoutId)).toBeUndefined();
    expect(await one("SELECT c.status, k.status AS cart FROM checkouts c JOIN carts k ON k.id = c.cart_id WHERE c.id = $1", [c.checkoutId])).toEqual({ status: "ABANDONED", cart: "OPEN" });
    expect((await one("SELECT payload->>'reason' AS why, status FROM outbox WHERE aggregate_id = $1 AND topic = 'payment.void'", [c.checkoutId]))).toEqual({ why: "CLOSED", status: "DONE" });
  });
});

describe("a refund the bank finishes later (04 §7)", () => {
  const slow = (status: RefundResult["status"], refundId: string): RefundResult => ({ providerRefundId: "re_slow", status, amountCents: 100, refundId });
  it("waits without failing, is never sent twice, and settles on the event or the sweep", async () => {
    const o = await captured();
    const id = (await inSystemTx(h.sys.pool, (tx) => createRefund(tx, h.clock.now(), { orderId: o.orderId, want: { amountCents: 100n }, reason: "OTHER", responsibility: "PLATFORM", requestedBy: { kind: "SUPPORT", id: null } }, () => "NOW"))).refundId;
    const send = vi.spyOn(h.mock, "refund").mockResolvedValue(slow("pending", id));
    const list = vi.spyOn(h.mock, "listRefunds").mockResolvedValue([slow("pending", id)]);
    await drain(h);
    const row = () => one("SELECT status FROM refunds WHERE id = $1", [id]);
    expect(await row()).toEqual({ status: "SUBMITTED" });
    expect(await one("SELECT status FROM outbox WHERE topic = 'payment.refund' AND aggregate_id = $1", [o.orderId])).toEqual({ status: "DONE" });
    expect(await settlePendingRefunds(h.sys)).toMatchObject({ checked: 1, changed: 0 }); // still waiting
    list.mockResolvedValue([slow("succeeded", id)]);
    await deliver(h, [event("refund.updated", "re_slow", "refund")]);
    expect(await row()).toEqual({ status: "SUCCEEDED" });
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("a dispute about a payment we don't know", () => {
  it("is looked for a few times, then a person gets it, once", async () => {
    const e = event("charge.dispute.created", "dp_stray", "dispute");
    vi.spyOn(h.mock, "retrieveDispute").mockResolvedValue({ id: "dp_stray", paymentIntentId: "pi_nobody", amountCents: 900, reason: "fraudulent", status: "needs_response", evidenceDueBy: null } as never);
    const open = async () => Number((await one("SELECT count(*) AS n FROM order_exceptions WHERE type = 'DISPUTE_OPENED' AND details->>'dispute_id' = 'dp_stray'")).n);
    await deliver(h, [e]);
    expect(await open()).toBe(0); // the payment may still be on its way
    for (let i = 0; i < 10; i++) { h.clock.advance(5 * MINUTE_MS); await drain(h); }
    expect(await open()).toBe(1);
    await deliver(h, [event("charge.dispute.updated", "dp_stray", "dispute")]);
    for (let i = 0; i < 10; i++) { h.clock.advance(5 * MINUTE_MS); await drain(h); }
    expect(await open()).toBe(1);
  });
});

describe("a restaurant that left Stripe", () => {
  const gone = () => vi.spyOn(h.mock, "accountReadiness").mockRejectedValue(new PaymentsProviderError("AUTH", "no access"));
  const store = () => one("SELECT status, pause_reason FROM stores WHERE slug = 'boba-lab-king'");
  it("an old event changes nothing while the account still answers", async () => {
    await deliver(h, [event("account.application.deauthorized", "ca_platform", "application")]);
    expect(await store()).toEqual({ status: "LIVE", pause_reason: null });
  });
  it("Pay says what is wrong instead of an unknown error, and the event pauses the store", async () => {
    const c = await guestReadyToPay(h, ++n);
    h.clock.advance(2 * MINUTE_MS); // the stored status is trusted for a minute only
    const spy = gone();
    await expect(payCheckout(h.deps, c.actor, c.checkoutId)).rejects.toMatchObject({ code: "MERCHANT_PAYMENTS_UNAVAILABLE" });
    spy.mockRejectedValue(new PaymentsProviderError("UNKNOWN_OUTCOME", "timeout"));
    await expect(payCheckout(h.deps, c.actor, c.checkoutId)).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    gone();
    await deliver(h, [event("account.application.deauthorized", "ca_platform", "application")]);
    expect(await store()).toEqual({ status: "PAUSED", pause_reason: "PAYMENTS_RESTRICTED" });
  });
});
