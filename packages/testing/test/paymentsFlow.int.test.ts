// Checkout → authorization → order, and the money effects after it (specs/04 §12 scenarios on the mock adapter).
import { PaymentsProviderError } from "@maple/adapters";
import { seedProfile } from "@maple/db/seed";
import { MINUTE_MS } from "@maple/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRefund, enqueueEffect, getOrderStatus, inSystemTx, orderReceipt, payCheckout, reconcileCheckouts, registerWalletDomains, trackingToken, trackOrder, type RefundReason } from "@maple/core";
import { createTestDb, type TestDb } from "../src/index.ts";
import { BOBA_ACCOUNT, deliver, deliverThin, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let h: Harness;
let n = 0;
// The expiry scenarios let several orders lapse; since M5 the 3rd miss in a day pauses the store (08 §4.3). Each
// scenario here starts from a LIVE store so they stay independent of order.
beforeEach(async () => {
  await db?.owner.query("UPDATE stores SET status = 'LIVE', paused_until = NULL, pause_reason = NULL, version = version + 1 WHERE pause_reason = 'MISSED_ORDERS'");
});

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
});
afterAll(async () => { await db.dispose(); });

/** A refund DJL Order pays for, so its fee comes back with it (04 §7.1). */
const refund = (orderId: string, amountCents: bigint, reason: RefundReason = "OTHER") => inSystemTx(h.sys.pool, (tx) =>
  createRefund(tx, h.clock.now(), { orderId, want: { amountCents }, reason, responsibility: "PLATFORM", requestedBy: { kind: "SUPPORT", id: null } }, () => "NOW"));

const count = async (sql: string, args: unknown[]) => Number((await db.owner.query(sql, args)).rows[0]?.n ?? 0);

/** Stand-in for M5's accept: PLACED → ACCEPTED and the capture effect, in one transaction. */
async function accept(orderId: string): Promise<void> {
  await inSystemTx(h.sys.pool, async (tx) => {
    await tx.query("UPDATE orders SET fulfillment_status = 'ACCEPTED', accepted_at = $2, version = version + 1 WHERE id = $1", [orderId, h.clock.now()]);
    await tx.query("UPDATE payments SET status = 'CAPTURE_PENDING', version = version + 1 WHERE order_id = $1", [orderId]);
    await enqueueEffect(tx, { topic: "payment.capture", aggregateId: orderId, effectKey: `capture:${orderId}`, payload: { order_id: orderId }, availableAt: h.clock.now() });
  });
  await drain(h);
}

async function placedOrder(): Promise<{ orderId: string; checkoutId: string; totalCents: number }> {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  return { orderId: o.id, checkoutId: c.checkoutId, totalCents: c.totalCents };
}

describe("payments.new_checkouts switch (09 §3.2)", () => {
  it("ADM-009: off stops new links and new payments, while an order already placed is still captured", async () => {
    const waiting = await guestReadyToPay(h, ++n);
    const { orderId } = await placedOrder();
    const flip = (on: boolean) => db.owner.query("UPDATE capabilities SET enabled = $1 WHERE key = 'payments.new_checkouts' AND scope_kind = 'GLOBAL'", [on]);
    await flip(false);
    try {
      await expect(payCheckout(h.deps, waiting.actor, waiting.checkoutId)).rejects.toMatchObject({ code: "ORDERING_PAUSED" });
      await expect(guestReadyToPay(h, ++n)).rejects.toMatchObject({ code: "ORDERING_PAUSED" });
      await accept(orderId);
      expect((await orderFor(db.owner, (await db.owner.query("SELECT checkout_id FROM orders WHERE id = $1", [orderId])).rows[0].checkout_id))?.payment_status).toBe("CAPTURED");
    } finally { await flip(true); }
  });
});

describe("authorization → order", () => {
  it("scenario 1: an authorized checkout becomes one PLACED order with an AUTHORIZED payment; cart CONVERTED", async () => {
    const c = await guestReadyToPay(h, ++n);
    expect(await orderFor(db.owner, c.checkoutId)).toBeUndefined();
    await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
    const o = await orderFor(db.owner, c.checkoutId);
    expect(o).toMatchObject({ fulfillment_status: "PLACED", payment_status: "AUTHORIZED", refund_status: "NONE" });
    const row = (await db.owner.query(
      `SELECT o.total_cents, o.customer_name_for_pickup, o.customer_phone_masked, o.livemode, p.amount_authorized_cents, p.stripe_account_id,
         k.status AS cart_status, c.status AS checkout_status
       FROM orders o JOIN payments p ON p.order_id = o.id JOIN carts k ON k.id = o.cart_id JOIN checkouts c ON c.id = o.checkout_id WHERE o.id = $1`, [o?.id])).rows[0];
    expect(row).toMatchObject({ customer_name_for_pickup: "Wei L", customer_phone_masked: "•••199", livemode: false, stripe_account_id: BOBA_ACCOUNT,
      cart_status: "CONVERTED", checkout_status: "COMPLETED" });
    expect(Number(row.total_cents)).toBe(c.totalCents);
    expect(Number(row.amount_authorized_cents)).toBe(c.totalCents);
    expect(await count("SELECT count(*) AS n FROM outbox WHERE effect_key = $1", [`deadline:${o?.id}`])).toBe(1);
  });

  it("EC-067: scenario 6 / EC-081: the same events delivered five times make exactly one order", async () => {
    const c = await guestReadyToPay(h, ++n);
    const events = h.mock.simulateConfirm(c.clientSecret, "authorize");
    for (let i = 0; i < 5; i++) await deliver(h, events);
    expect(await count("SELECT count(*) AS n FROM orders WHERE checkout_id = $1", [c.checkoutId])).toBe(1);
    expect(await count("SELECT count(*) AS n FROM inbound_webhooks WHERE provider_event_id = ANY($1)", [events.map((e) => e.id)])).toBe(events.length);
  });

  it("EC-066: scenario 7: webhooks lost → reconcile.checkouts creates the order from a provider read", async () => {
    const c = await guestReadyToPay(h, ++n);
    h.mock.simulateConfirm(c.clientSecret, "authorize"); // events dropped on the floor
    h.clock.advance(3 * MINUTE_MS);
    const report = await reconcileCheckouts(h.sys);
    expect(report.changed).toBeGreaterThanOrEqual(1);
    expect(await orderFor(db.owner, c.checkoutId)).toMatchObject({ payment_status: "AUTHORIZED" });
  });

  it("EC-063: scenario 12: a declined card leaves the checkout payable with the decline code and no order", async () => {
    const c = await guestReadyToPay(h, ++n);
    await deliver(h, h.mock.simulateConfirm(c.clientSecret, "decline"));
    expect(await orderFor(db.owner, c.checkoutId)).toBeUndefined();
    const row = (await db.owner.query("SELECT status, last_payment_error FROM checkouts WHERE id = $1", [c.checkoutId])).rows[0];
    expect(row.status).toBe("AWAITING_PAYMENT");
    expect(row.last_payment_error).toBeTruthy();
  });

  it("EC-068: scenario 13: an authorization that does not match the quote makes no order, cancels the PI and opens PAYMENT_MISMATCH", async () => {
    const c = await guestReadyToPay(h, ++n);
    const events = h.mock.simulateConfirm(c.clientSecret, "authorize");
    await db.owner.query("UPDATE checkouts SET stripe_account_id = 'acct_mock_seed_999999', version = version + 1 WHERE id = $1", [c.checkoutId]); // tamper
    await deliver(h, events);
    expect(await orderFor(db.owner, c.checkoutId)).toBeUndefined();
    expect(await count("SELECT count(*) AS n FROM order_exceptions WHERE type = 'PAYMENT_MISMATCH' AND details->>'checkout_id' = $1", [c.checkoutId])).toBe(1);
    const piId = (events.find((e) => e.type === "payment_intent.amount_capturable_updated")?.data.object.id) ?? "";
    expect((await h.mock.retrievePaymentIntent(piId, BOBA_ACCOUNT)).status).toBe("canceled");
  });
});

describe("stray authorizations (security review H2)", () => {
  /** The pre-fix H1 state: the row re-bound to a new attempt while its first session stayed payable. */
  async function twoLiveSessions() {
    const c = await guestReadyToPay(h, ++n);
    await db.owner.query(
      "UPDATE checkouts SET status = 'OPEN', stripe_checkout_session_id = NULL, payment_started_at = NULL, payment_attempt = payment_attempt + 1, version = version + 1 WHERE id = $1",
      [c.checkoutId]);
    const second = await payCheckout(h.deps, c.actor, c.checkoutId);
    const piOf = (events: ReadonlyArray<{ type: string; data: { object: { id: string } } }>) =>
      events.find((e) => e.type === "payment_intent.amount_capturable_updated")?.data.object.id ?? "";
    return { c, firstSecret: c.clientSecret, secondSecret: second.client_secret, piOf };
  }

  it("an authorization from a session the checkout no longer uses makes no order and is voided; the current one still works", async () => {
    const { c, firstSecret, secondSecret, piOf } = await twoLiveSessions();
    const stray = h.mock.simulateConfirm(firstSecret, "authorize");
    await deliver(h, stray);
    expect(await orderFor(db.owner, c.checkoutId)).toBeUndefined();
    expect((await h.mock.retrievePaymentIntent(piOf(stray), BOBA_ACCOUNT)).status).toBe("canceled");
    expect(await count("SELECT count(*) AS n FROM order_exceptions WHERE type = 'PAYMENT_MISMATCH' AND details->>'payment_intent_id' = $1", [piOf(stray)])).toBe(1);
    await deliver(h, h.mock.simulateConfirm(secondSecret, "authorize"));
    expect(await orderFor(db.owner, c.checkoutId)).toMatchObject({ payment_status: "AUTHORIZED" });
  });

  it("a second authorization for an already-paid checkout is voided, and the order keeps the first", async () => {
    const { c, firstSecret, secondSecret, piOf } = await twoLiveSessions();
    const paid = h.mock.simulateConfirm(secondSecret, "authorize");
    await deliver(h, paid);
    const extra = h.mock.simulateConfirm(firstSecret, "authorize");
    await deliver(h, extra);
    expect(await count("SELECT count(*) AS n FROM orders WHERE checkout_id = $1", [c.checkoutId])).toBe(1);
    expect((await db.owner.query("SELECT p.payment_intent_id FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.checkout_id = $1", [c.checkoutId])).rows[0]?.payment_intent_id).toBe(piOf(paid));
    expect((await h.mock.retrievePaymentIntent(piOf(extra), BOBA_ACCOUNT)).status).toBe("canceled");
    expect((await h.mock.retrievePaymentIntent(piOf(paid), BOBA_ACCOUNT)).status).toBe("requires_capture");
  });
});

describe("money effects", () => {
  it("scenario 1 (cont.): accept → capture → CAPTURED for the full amount", async () => {
    const o = await placedOrder();
    await accept(o.orderId);
    const p = (await db.owner.query("SELECT status, amount_captured_cents FROM payments WHERE order_id = $1", [o.orderId])).rows[0];
    expect(p.status).toBe("CAPTURED");
    expect(Number(p.amount_captured_cents)).toBe(o.totalCents);
  });

  it("EC-221: scenario 3 / ADR-007: nobody accepts in time → EXPIRED and the authorization is voided", async () => {
    const o = await placedOrder();
    h.clock.advance(10 * MINUTE_MS);
    await drain(h);
    expect(await orderFor(db.owner, o.checkoutId)).toMatchObject({ fulfillment_status: "EXPIRED", payment_status: "VOIDED" });
  });

  it("EC-080 / EC-084: an order the restaurant didn't take comes back with similar places open now, for two hours", async () => {
    await db.owner.query("UPDATE stores SET cuisine_tags = (SELECT cuisine_tags FROM stores WHERE id = $1), version = version + 1 WHERE slug = 'pho-linh-spadina'", [seedIds.bobaLab]);
    const o = await placedOrder();
    const cartId = (await db.owner.query("SELECT cart_id FROM orders WHERE id = $1", [o.orderId])).rows[0].cart_id as string;
    const status = () => getOrderStatus(h.deps, { kind: "guest_cart", cartId }, { cartId });
    expect((await status()).alternatives).toBeUndefined(); // still waiting: nothing to replace
    h.clock.advance(10 * MINUTE_MS);
    await drain(h);
    const slugs = (await status()).alternatives?.map((a) => a.slug);
    expect(slugs).toContain("pho-linh-spadina");
    expect(slugs).not.toContain("boba-lab-king");
    h.clock.advance(2 * 60 * MINUTE_MS);
    expect((await status()).alternatives).toBeUndefined();
  });

  it("UX-007: the order page and receipt name the card once it is charged; assistants don't get it (10 §6.1)", async () => {
    const o = await placedOrder();
    const cartId = (await db.owner.query("SELECT cart_id FROM orders WHERE id = $1", [o.orderId])).rows[0].cart_id as string;
    const proof = { token: trackingToken(h.deps.tokenPepper, o.orderId, cartId), sessionUserId: null };
    expect((await trackOrder(h.deps, o.orderId, proof)).card).toBeUndefined(); // only held
    await accept(o.orderId);
    expect(await trackOrder(h.deps, o.orderId, proof)).toMatchObject({ charged: "CHARGED", card: { brand: "visa", last4: "4242" } });
    expect((await orderReceipt(h.deps, o.orderId, proof)).card).toEqual({ brand: "visa", last4: "4242" });
    expect(await getOrderStatus(h.deps, { kind: "guest_cart", cartId }, { cartId })).not.toHaveProperty("card");
    await db.owner.query("UPDATE payments SET payment_method_brand = 'eftpos_au', version = version + 1 WHERE order_id = $1", [o.orderId]);
    expect((await trackOrder(h.deps, o.orderId, proof)).card).toEqual({ brand: "other", last4: "4242" });
    await db.owner.query("UPDATE payments SET payment_method_brand = NULL, payment_method_last4 = NULL, version = version + 1 WHERE order_id = $1", [o.orderId]);
    expect((await trackOrder(h.deps, o.orderId, proof)).card).toBeUndefined(); // Link, Klarna
  });

  it("scenario 8: capture response lost → retried with the same key → one capture, CAPTURED", async () => {
    const o = await placedOrder();
    const real = h.mock.capture.bind(h.mock);
    let calls = 0;
    h.mock.capture = async (req, key) => {
      calls++;
      const result = await real(req, key);
      if (calls === 1) throw new PaymentsProviderError("UNKNOWN_OUTCOME", "socket hang up after send");
      return result;
    };
    try {
      await accept(o.orderId);
      h.clock.advance(MINUTE_MS); // past the retry backoff
      await drain(h);
    } finally {
      h.mock.capture = real;
    }
    expect(calls).toBe(2);
    const p = (await db.owner.query("SELECT status, amount_captured_cents FROM payments WHERE order_id = $1", [o.orderId])).rows[0];
    expect(p.status).toBe("CAPTURED");
    expect(Number(p.amount_captured_cents)).toBe(o.totalCents);
  });

  it("scenario 9: partial then full refund; an over-refund is refused; the platform fee goes back once", async () => {
    const o = await placedOrder();
    await accept(o.orderId);
    await refund(o.orderId, 50n, "MISSING_ITEM");
    await drain(h);
    expect(await orderFor(db.owner, o.checkoutId)).toMatchObject({ refund_status: "PARTIAL" });
    await expect(refund(o.orderId, BigInt(o.totalCents)))
      .rejects.toMatchObject({ code: "REFUND_EXCEEDS_CAPTURED" });
    await refund(o.orderId, BigInt(o.totalCents - 50));
    await drain(h);
    expect(await orderFor(db.owner, o.checkoutId)).toMatchObject({ refund_status: "FULL" });
    const refunded = (await db.owner.query("SELECT amount_refunded_cents FROM payments WHERE order_id = $1", [o.orderId])).rows[0];
    expect(Number(refunded.amount_refunded_cents)).toBe(o.totalCents);
    expect(await count("SELECT count(*) AS n FROM outbox WHERE topic = 'appfee.refund' AND status = 'DONE' AND aggregate_id = $1", [o.orderId])).toBe(2);
  });

  it("refunds before capture are refused (void instead)", async () => {
    const o = await placedOrder();
    await expect(refund(o.orderId, 100n))
      .rejects.toMatchObject({ code: "REFUND_NOT_ALLOWED" });
  });

  it("scenario 10: an open dispute blocks refunds", async () => {
    const o = await placedOrder();
    await accept(o.orderId);
    const pi = (await db.owner.query("SELECT payment_intent_id FROM payments WHERE order_id = $1", [o.orderId])).rows[0].payment_intent_id;
    await deliver(h, [h.mock.simulateDispute(pi, BOBA_ACCOUNT)]);
    expect(await count("SELECT count(*) AS n FROM disputes WHERE order_id = $1", [o.orderId])).toBe(1);
    await expect(refund(o.orderId, 100n)).rejects.toMatchObject({ code: "REFUND_NOT_ALLOWED" });
    // EC-162: lost means the bank already gave the money back; a refund would pay the customer twice.
    await db.owner.query("UPDATE disputes SET status = 'lost' WHERE order_id = $1", [o.orderId]);
    await expect(refund(o.orderId, 100n)).rejects.toMatchObject({ code: "REFUND_NOT_ALLOWED" });
  });
});

describe("connected account status", () => {
  it("04 §2: the checkout domain is registered on every restaurant's account, and one that fails is tried again", async () => {
    await db.owner.query("UPDATE stripe_accounts SET apple_pay_domain_registered = false");
    const register = vi.spyOn(h.mock, "registerPaymentMethodDomain").mockRejectedValueOnce(new Error("provider down"));
    const accounts = await count("SELECT count(*) AS n FROM stripe_accounts", []);
    expect(await registerWalletDomains(h.sys, "https://www.maple.test")).toEqual({ checked: accounts, changed: accounts - 1, failed: 1 });
    expect(register.mock.calls.every(([, domain]) => domain === "www.maple.test")).toBe(true);
    h.clock.advance(60 * MINUTE_MS);
    expect(await registerWalletDomains(h.sys, "https://www.maple.test")).toEqual({ checked: 1, changed: 1, failed: 0 });
    expect(await registerWalletDomains(h.sys, "https://www.maple.test")).toEqual({ checked: 0, changed: 0, failed: 0 });
  });

  it("an event about a part of an account (a capability, a person) is ignored, not failed", async () => {
    const looked = vi.spyOn(h.mock, "accountReadiness");
    await deliverThin(h, {
      id: "evt_account_part", object: "v2.core.event", type: "v1.capability.updated", created: h.clock.now().toISOString(), livemode: false,
      related_object: { id: "transfers", type: "capability", url: `/v1/accounts/${BOBA_ACCOUNT}/capabilities/transfers` },
    });
    expect(looked).not.toHaveBeenCalled();
    looked.mockRestore();
    const row = (await db.owner.query("SELECT status FROM outbox WHERE effect_key = 'webhook:stripe_v2:evt_account_part'")).rows[0];
    expect(row).toEqual({ status: "DONE" });
  });

  it("scenario 14: a restricted account pauses the merchant's live stores; open orders still capture", async () => {
    const o = await placedOrder();
    await deliverThin(h, h.mock.simulateAccountRestricted(BOBA_ACCOUNT));
    const store = (await db.owner.query("SELECT status, pause_reason FROM stores WHERE id = $1", [seedIds.bobaLab])).rows[0];
    expect(store).toEqual({ status: "PAUSED", pause_reason: "PAYMENTS_RESTRICTED" });
    await accept(o.orderId);
    expect(await orderFor(db.owner, o.checkoutId)).toMatchObject({ payment_status: "CAPTURED" });
  });
});
