// A DJL Order credit from the price to the last refund, on real Postgres with row-level security (M11 §4.3; EC-251 to EC-254, EC-264
// to EC-266). The restaurant must end with its full price, we must never pay more than the credit, and nothing may happen
// twice, whatever is retried, repeated or raced.
import { acceptWithChanges, abandonCheckout, acceptOrder, cannotFulfil, capturePayment, createQuote, issueMerchantRefund, issueStaffRefund, onDispute, onIntentSettled, orderReceipt, previewMerchantRefund, readStatement, readStoreCredits, reconcileFeesForDay, refreshCheckout, rejectOrder, requeryPayment, trackingToken, type AdminActor, type AdminDeps, type OutboxRow } from "@maple/core";
import { PaymentsProviderError } from "@maple/adapters";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asActor } from "../src/db/testDb.ts";
import { creditWorld, owner, staff, STORE, type CreditWorld } from "./credits.fixture.ts";
import { deliver, drain } from "./paymentsFlow.fixture.ts";

let w: CreditWorld;
beforeAll(async () => { w = await creditWorld(); });
afterAll(async () => { await w.db.dispose(); });
beforeEach(async () => { w.h.clock.advance(1_000); await w.db.owner.query("DELETE FROM rate_limit_windows"); });
afterEach(async () => { await w.check(); });

const status = async (checkoutId: string) => (await w.one<{ status: string }>("SELECT status FROM order_credits WHERE checkout_id = $1", [checkoutId]))?.status;
interface Paid { captured: number; fee: number; total: number; credit: number; payment_status: string; spent: number; owed: number; state: string }
const paid = (id: string) => w.one<Paid>(
  `SELECT p.amount_captured_cents::int AS captured, p.application_fee_cents::int AS fee, o.total_cents::int AS total, o.credit_cents AS credit, o.payment_status, c.spent_cents AS spent, c.owed_cents AS owed, c.status AS state
   FROM orders o JOIN payments p ON p.order_id = o.id LEFT JOIN order_credits c ON c.order_id = o.id WHERE o.id = $1`, [id]);
const intent = async (id: string) => {
  const { pi } = await w.one<{ pi: string }>("SELECT payment_intent_id AS pi FROM payments WHERE order_id = $1", [id]);
  return w.h.mock.store.read().intents[pi];
};
const cases = (type: string) => w.all("SELECT details FROM order_exceptions WHERE type = $1", [type]);
/** Nobody is owed anything before the test's own order. */
const clean = async () => { await w.db.owner.query("INSERT INTO store_credit_entries (store_id, kind, delta_cents, order_id, note, created_by, approved_by, effect_key, created_at) SELECT store_id, 'PAID_OUT', -owed_cents, NULL, 'x', $1, $3, gen_random_uuid()::text, $2 FROM store_credit_accounts WHERE owed_cents > 0", [owner.userId, w.h.clock.now(), staff.userId]);
  await w.db.owner.query("INSERT INTO store_credit_entries (store_id, kind, delta_cents, order_id, effect_key, created_at) SELECT a.store_id, 'OWED', -a.owed_cents, (SELECT id FROM orders o WHERE o.store_id = a.store_id LIMIT 1), gen_random_uuid()::text, $1 FROM store_credit_accounts a WHERE a.owed_cents < 0", [w.h.clock.now()]);
};

describe("paying with a credit", () => {
  it("EC-252, golden: $25.00 of food, $5.00 credit: pays $24.38, our fee is $0.00, we owe $3.87, and the receipt shows it in that order", async () => {
    await clean();
    const mei = await w.person({ credit: 500 });
    const o = await w.placed(mei);
    expect(o).toMatchObject({ total: 2438, credit: 500 });
    expect(await w.balance(mei)).toEqual([0, 500]);
    expect(await w.owed()).toBe(0); // nothing is owed before the card is charged
    await w.accept(o.id);
    expect(await paid(o.id)).toEqual({ captured: 2438, fee: 0, total: 2438, credit: 500, payment_status: "CAPTURED", spent: 500, owed: 387, state: "SPENT" });
    expect((await intent(o.id))?.applicationFeeId).toBeNull();
    expect([await w.balance(mei), await w.owed()]).toEqual([[0, 0], 387]);
    const { cart_id } = await w.one<{ cart_id: string }>("SELECT cart_id FROM orders WHERE id = $1", [o.id]);
    const r = await orderReceipt(w.h.deps, o.id, { token: trackingToken(w.h.deps.tokenPepper, o.id, cart_id), sessionUserId: null });
    expect(r).toMatchObject({ subtotal_cents: 2500, tax_cents: 338, service_fee_cents: 100, credit_cents: 500, total_cents: 2438 });
  });

  it("the debt is paid back from the fees of the next orders, always leaving one cent, and the capture carries the fee", async () => {
    await clean();
    const mei = await w.person({ credit: 500 });
    await w.accept((await w.placed(mei)).id);
    const fees: number[] = [];
    for (let i = 0; i < 4; i++) {
      const o = await w.placed(null);
      await w.accept(o.id);
      fees.push((await intent(o.id))?.applicationFeeAmount ?? -1);
      expect((await paid(o.id)).fee).toBe(fees[i]);
    }
    expect(fees).toEqual([1, 1, 1, 113 - (387 - 3 * 112)]);
    expect(await w.owed()).toBe(0);
  });

  it("guests, small orders and a switched-off growth.spend pay the plain price", async () => {
    const [mei, li] = [await w.person({ credit: 500 }), await w.person({ credit: 500 })];
    expect(await w.basket(null)).toMatchObject({ total: 2938, credit: 0 });
    expect(await w.basket(mei, 2)).toMatchObject({ credit: 0 }); // $12.50
    await w.db.owner.query("UPDATE capabilities SET enabled = false WHERE key = 'growth.spend'");
    try { expect(await w.basket(li)).toMatchObject({ total: 2938, credit: 0 }); } finally { await w.db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'growth.spend'"); }
  });

  it("EC-251: one credit in two tabs: one pays, the other is told the price changed, gets a new one and can pay it", async () => {
    const mei = await w.person({ credit: 500 });
    const [a, b] = [await w.checkout(await w.basket(mei)), await w.checkout(await w.basket(mei))];
    const tries = await Promise.allSettled([w.pay(a), w.pay(b)]);
    expect(tries.map((t) => t.status).sort()).toEqual(["fulfilled", "rejected"]);
    const [won, lost] = tries[0].status === "fulfilled" ? [a, b] : [b, a];
    expect(tries.find((t) => t.status === "rejected")).toMatchObject({ reason: { code: "QUOTE_MISMATCH", details: { reason: "CREDIT_CHANGED" } } });
    expect(await w.balance(mei)).toEqual([0, 500]);
    const again = await refreshCheckout(w.h.deps, lost.page, lost.checkoutId);
    expect(again).toMatchObject({ review: { quote: { total_cents: 2938 } }, diff: { increased: true, fields: ["credit"] } });
    await w.card(await w.pay(lost));
    await w.card(await w.pay(won));
    expect(await w.all("SELECT total_cents::int AS t FROM orders WHERE user_id = $1 ORDER BY 1", [mei])).toEqual([{ t: 2438 }, { t: 2938 }]);
  });

  it("Pay, back to edit, Pay again, a declined card, then another card: set aside once at a time and never a dead end", async () => {
    const mei = await w.person({ credit: 500 });
    const first = await w.checkout(await w.basket(mei));
    await w.pay(first);
    expect(await w.balance(mei)).toEqual([0, 500]);
    for (let round = 0; round < 3; round++) {
      await abandonCheckout(w.h.deps, first.page, first.checkoutId);
      expect([await w.balance(mei), await status(first.checkoutId)]).toEqual([[500, 0], "RELEASED"]);
      const { revision } = await w.one<{ revision: number }>("SELECT revision FROM carts WHERE id = $1", [first.cartId]);
      const q = await createQuote(w.h.deps, first.page, { cartId: first.cartId, body: { expected_revision: revision, fulfillment: "PICKUP" } });
      expect(q.credit_cents).toBe(500);
      await w.checkout({ ...first, quoteId: q.quote_id, quoteHash: q.quote_hash });
      await w.pay(first);
      expect(await w.balance(mei)).toEqual([0, 500]);
    }
    const secret = await w.pay(first); // the same tap again
    expect(await w.balance(mei)).toEqual([0, 500]);
    await w.card(secret, "decline");
    expect(await w.pay(first)).toBe(secret); // the same form, another card
    await w.card(secret);
    expect(await w.all("SELECT kind, count(*)::int AS n FROM credit_entries WHERE user_id = $1 GROUP BY kind ORDER BY kind", [mei])).toEqual([{ kind: "EARN", n: 1 }, { kind: "RELEASE", n: 3 }, { kind: "RESERVE", n: 4 }]);
    expect(await w.all("SELECT credit_cents FROM orders WHERE user_id = $1", [mei])).toEqual([{ credit_cents: 500 }]);
  });

  it("a payment that could not start gives the credit back, and the next try works", async () => {
    const mei = await w.person({ credit: 500 });
    const o = await w.checkout(await w.basket(mei));
    const create = w.h.mock.createCheckoutSession.bind(w.h.mock);
    w.h.mock.createCheckoutSession = async () => { throw new PaymentsProviderError("INVALID_REQUEST", "no"); };
    try { await expect(w.pay(o)).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" }); } finally { w.h.mock.createCheckoutSession = create; }
    expect(await w.balance(mei)).toEqual([500, 0]);
    await w.pay(o);
    expect(await w.balance(mei)).toEqual([0, 500]);
  });

  it("the price is refreshed while a credit is set aside: it comes back first, and the new amount is taken", async () => {
    const mei = await w.person({ credit: 500 });
    const o = await w.checkout(await w.basket(mei));
    await w.pay(o);
    await w.db.owner.query("INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at) VALUES ($1, 'EARN', 100, 0, 'STAFF', $1, $2, now())", [mei, `more:${mei}`]);
    expect((await refreshCheckout(w.h.deps, o.page, o.checkoutId)).review.quote).toMatchObject({ credit_cents: 500, total_cents: 2438 });
    expect(await w.balance(mei)).toEqual([600, 0]);
    // Another amount: part of the credit was taken back meanwhile.
    await w.pay(o);
    await w.db.owner.query("UPDATE credit_accounts SET available_cents = available_cents WHERE user_id = $1", [mei]);
    await w.db.owner.query("INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at) VALUES ($1, 'CANCEL', -100, 0, 'STAFF', $1, $2, now())", [mei, `less:${mei}`]);
    const next = await refreshCheckout(w.h.deps, o.page, o.checkoutId);
    expect(next.review.quote.credit_cents).toBe(500);
    await w.db.owner.query("INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at) VALUES ($1, 'CANCEL', -300, 0, 'STAFF', $1, $2, now())", [mei, `less2:${mei}`]);
    await expect(w.pay(o)).rejects.toMatchObject({ code: "QUOTE_MISMATCH" });
    expect((await refreshCheckout(w.h.deps, o.page, o.checkoutId)).review.quote).toMatchObject({ credit_cents: 200, total_cents: 2738 });
    await w.card(await w.pay(o));
    expect(await w.all("SELECT total_cents::int AS t, credit_cents AS c FROM orders WHERE checkout_id = $1", [o.checkoutId])).toEqual([{ t: 2738, c: 200 }]);
  });

  it.each(["DELETED", "LOCKED"])("an account that is %s between the price and Pay: no credit, a new price, and no dead end", async (state) => {
    const mei = await w.person({ credit: 500 });
    const o = await w.checkout(await w.basket(mei));
    await w.db.owner.query("UPDATE users SET status = $2, version = version + 1 WHERE id = $1", [mei, state]);
    await expect(w.pay(o)).rejects.toMatchObject({ code: "QUOTE_MISMATCH" });
    expect((await refreshCheckout(w.h.deps, o.page, o.checkoutId)).review.quote).toMatchObject({ total_cents: 2938 });
    expect(await w.pay(o)).toEqual(expect.any(String));
    expect(await w.balance(mei)).toEqual([500, 0]);
  });

  it("a card that is approved after the checkout ended: the hold is released, no order, the credit stays unspent", async () => {
    const mei = await w.person({ credit: 500 });
    const o = await w.checkout(await w.basket(mei));
    const secret = await w.pay(o);
    const events = w.h.mock.simulateConfirm(secret, "authorize");
    await w.db.owner.query("UPDATE checkouts SET status = 'EXPIRED', version = version + 1 WHERE id = $1", [o.checkoutId]); // the sweep was faster
    expect(await w.balance(mei)).toEqual([500, 0]);
    await deliver(w.h, events);
    await deliver(w.h, events);
    expect(await w.all("SELECT id FROM orders WHERE user_id = $1", [mei])).toEqual([]);
    expect(Object.values(w.h.mock.store.read().intents).filter((i) => i.metadata["checkout_id"] === o.checkoutId).map((i) => i.status)).toEqual(["canceled"]);
    expect([await w.balance(mei), await status(o.checkoutId)]).toEqual([[500, 0], "RELEASED"]);
  });

  it("a payment whose credit isn't set aside never becomes an order: the hold is released and staff hear about it", async () => {
    const mei = await w.person({ credit: 500 });
    const o = await w.checkout(await w.basket(mei));
    const secret = await w.pay(o);
    await w.db.owner.query("UPDATE order_credits SET reserved_cents = 499 WHERE checkout_id = $1", [o.checkoutId]);
    await w.card(secret);
    expect(await w.all("SELECT id FROM orders WHERE user_id = $1", [mei])).toEqual([]);
    expect(Object.values(w.h.mock.store.read().intents).filter((i) => i.metadata["checkout_id"] === o.checkoutId).map((i) => i.status)).toEqual(["canceled"]);
    await w.db.owner.query("UPDATE order_credits SET reserved_cents = 500 WHERE checkout_id = $1", [o.checkoutId]);
  });

  it("the customer's own database access can neither read nor write credits, nor set one aside for somebody else's checkout", async () => {
    const [mei, eve] = [await w.person({ credit: 500 }), await w.person()];
    const o = await w.checkout(await w.basket(mei));
    const as = (userId: string, sql: string, args: unknown[]) => asActor(w.db, { kind: "customer", userId, actorKey: `user:${userId}` }, async (tx) => (await tx.query(sql, args)).rows);
    await expect(as(mei, "SELECT * FROM credit_accounts", [])).rejects.toThrow("permission denied");
    await expect(as(mei, "INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at) VALUES ($1, 'EARN', 500, 0, 'STAFF', $1, 'x', now())", [mei])).rejects.toThrow("permission denied");
    expect(await as(eve, "SELECT cart_credit_available($1) AS a, reserve_checkout_credit($2, now()) AS r", [o.cartId, o.checkoutId])).toEqual([{ a: 0, r: false }]);
  });
});

describe("the kitchen's answer", () => {
  it("rejected or nobody answers: the credit goes back once, nothing is owed, and it can be used again", async () => {
    const before = await w.owed();
    const mei = await w.person({ credit: 500 });
    const a = await w.placed(mei);
    await rejectOrder(w.board, staff, { orderId: a.id, expectedVersion: await w.version(a.id), reason: "TOO_BUSY" });
    await w.settle();
    expect([await w.balance(mei), await status(a.checkoutId)]).toEqual([[500, 0], "RELEASED"]);
    const b = await w.placed(mei);
    w.h.clock.advance(11 * 60_000);
    await w.settle();
    expect([await w.balance(mei), (await paid(b.id)).payment_status, await w.owed()]).toEqual([[500, 0], "VOIDED", before]);
  });

  it("EC-253: dishes taken off so the food drops under $15.00: the credit stays, tax follows the food, the restaurant is made whole", async () => {
    await clean();
    const mei = await w.person({ credit: 500 });
    const o = await w.placed(mei);
    const { id } = await w.one<{ id: string }>("SELECT id FROM order_items WHERE order_id = $1", [o.id]);
    await acceptWithChanges(w.board, staff, { orderId: o.id, expectedVersion: await w.version(o.id), prepMinutes: 15, removals: [{ orderItemId: id, quantity: 2 }] });
    await w.settle();
    const full = 1250 + 163 + 113;
    expect(await paid(o.id)).toMatchObject({ captured: full - 500, total: full - 500, credit: 500, spent: 500, fee: 0, owed: 387 });
    expect(await w.owed()).toBe(387);
  });

  it("EC-266: the charge fails after accepting: no debt, the credit goes back, and the repayment it carried is owed again", async () => {
    await clean();
    await w.accept((await w.placed(await w.person({ credit: 500 }))).id);
    expect(await w.owed()).toBe(387);
    const li = await w.person({ credit: 60 });
    const o = await w.placed(li);
    const capture = w.h.mock.capture.bind(w.h.mock);
    w.h.mock.capture = async () => { throw new PaymentsProviderError("DECLINED", "no", "card_declined"); };
    try { await w.accept(o.id); } finally { w.h.mock.capture = capture; }
    expect(await paid(o.id)).toMatchObject({ payment_status: "CAPTURE_FAILED", state: "RELEASED", spent: 0 });
    expect([await w.balance(li), await w.owed()]).toEqual([[60, 0], 387]);
    // The provider says later that it did go through: spent after all, and the repayment counts again.
    const row = await w.one<{ payload: { application_fee_cents: number; repaid_cents: number } }>("SELECT payload FROM outbox WHERE topic = 'payment.capture' AND aggregate_id = $1", [o.id]);
    expect(row.payload).toMatchObject({ application_fee_cents: 1, repaid_cents: 52 });
    const p = await w.one<{ pi: string; account: string }>("SELECT payment_intent_id AS pi, stripe_account_id AS account FROM payments WHERE order_id = $1", [o.id]);
    await w.h.mock.capture({ paymentIntentId: p.pi, accountId: p.account, applicationFeeCents: 1 }, `capture:${o.id}`);
    await requeryPayment(w.h.sys, o.id);
    expect(await paid(o.id)).toMatchObject({ payment_status: "CAPTURED", state: "SPENT", spent: 60, fee: 1 });
    expect([await w.balance(li), await w.owed()]).toEqual([[0, 0], 387 - 52]);
  });

  it("called failed, the credit spent elsewhere, then the charge went through after all: a full refund returns only what was really taken", async () => {
    const li = await w.person({ credit: 500 });
    const o = await w.placed(li);
    const capture = w.h.mock.capture.bind(w.h.mock);
    w.h.mock.capture = async () => { throw new PaymentsProviderError("DECLINED", "no", "card_declined"); };
    try { await w.accept(o.id); } finally { w.h.mock.capture = capture; }
    await w.db.owner.query("INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at) VALUES ($1, 'CANCEL', -400, 0, 'STAFF', $1, $2, now())", [li, `spent:${li}`]);
    const p = await w.one<{ pi: string; account: string }>("SELECT payment_intent_id AS pi, stripe_account_id AS account FROM payments WHERE order_id = $1", [o.id]);
    await w.h.mock.capture({ paymentIntentId: p.pi, accountId: p.account }, `capture:${o.id}`);
    await requeryPayment(w.h.sys, o.id);
    expect([await w.balance(li), (await paid(o.id)).state]).toEqual([[0, 0], "SPENT"]);
    expect(await w.all("SELECT details->>'short_cents' AS short FROM order_exceptions WHERE order_id = $1 AND type = 'CREDIT_MISMATCH'", [o.id])).toEqual([{ short: "400" }]);
    await w.db.owner.query("UPDATE orders SET fulfillment_status = 'COMPLETED', version = version + 1 WHERE id = $1", [o.id]);
    await w.refund(o.id, 2438);
    expect(await w.balance(li)).toEqual([100, 0]);
  });

  it("the answer is lost: the same fee goes out under the same key, and the debt is repaid once", async () => {
    await clean();
    await w.accept((await w.placed(await w.person({ credit: 500 }))).id);
    const o = await w.placed(null);
    const sent: unknown[] = [];
    const capture = w.h.mock.capture.bind(w.h.mock);
    let lose = true;
    w.h.mock.capture = async (req, key) => {
      sent.push([req.applicationFeeCents, key]);
      const done = await capture(req, key);
      if (lose) { lose = false; throw new PaymentsProviderError("UNKNOWN_OUTCOME", "timeout"); }
      return done;
    };
    try {
      await w.accept(o.id);
      await w.accept((await w.placed(null)).id); // another order repays in between
      w.h.clock.advance(5_000);
      await drain(w.h);
    } finally { w.h.mock.capture = capture; }
    expect(sent.filter((s) => (s as unknown[])[1] === `capture:${o.id}`)).toEqual([[1, `capture:${o.id}`], [1, `capture:${o.id}`]]);
    expect(await w.owed()).toBe(387 - 112 - 112);
  });

  it("two workers and a webhook settle the same charge: spent once, owed once", async () => {
    await clean();
    const mei = await w.person({ credit: 500 });
    const o = await w.placed(mei);
    await acceptOrder(w.board, staff, { orderId: o.id, expectedVersion: await w.version(o.id), prepMinutes: 15 });
    const row = await w.one<{ id: string; topic: "payment.capture"; aggregate_id: string; effect_key: string; payload: Record<string, unknown> }>("SELECT id::text, topic, aggregate_id, effect_key, payload FROM outbox WHERE topic = 'payment.capture' AND aggregate_id = $1", [o.id]);
    const work: OutboxRow = { id: row.id, topic: row.topic, aggregateId: row.aggregate_id, effectKey: row.effect_key, payload: row.payload, attempts: 1 };
    const p = await w.one<{ pi: string; account: string }>("SELECT payment_intent_id AS pi, stripe_account_id AS account FROM payments WHERE order_id = $1", [o.id]);
    await Promise.all([capturePayment(w.h.sys, work), capturePayment(w.h.sys, work)]);
    await Promise.all([onIntentSettled(w.h.sys, p.pi, p.account), capturePayment(w.h.sys, work), w.settle()]);
    expect(await w.all("SELECT kind, delta_cents::int AS d FROM store_credit_entries WHERE order_id = $1", [o.id])).toEqual([{ kind: "OWED", d: 387 }]);
    expect(await w.balance(mei)).toEqual([0, 0]);
  });
});

describe("refunds", () => {
  const admin = (): AdminDeps => ({ ...w.h.sys, requireMfa: false });
  const support = (): AdminActor => ({ userId: "00000000-0000-7000-8000-000000000005", role: "ADMIN", requestId: "req_test", ip: null, recentAuthAt: w.h.clock.now() });

  it("EC-254: part, then the rest: only the card's money goes back, the restaurant bears the dish's full price as without a credit, the credit returns once", async () => {
    await clean();
    const mei = await w.person({ credit: 500 });
    const o = await w.placed(mei);
    await w.accept(o.id);
    await w.refund(o.id, 1219); // half of $24.38
    expect([await w.owed(), await w.balance(mei)]).toEqual([387 - 250, [0, 0]]); // $12.19 in cash and $2.50 of the credit
    await expect(w.refund(o.id, 1220)).rejects.toMatchObject({ code: "REFUND_EXCEEDS_CAPTURED" });
    await w.refund(o.id, 1219);
    expect([await w.owed(), await w.balance(mei), await status(o.checkoutId)]).toEqual([387 - 500, [500, 0], "RETURNED"]); // our $1.13 stays ours, as for any order the restaurant spoiled (04 §7.1)
  });

  it("every dish refunded one by one: the last cents and the credit go back, once; the service fee is still there to refund", async () => {
    await clean();
    const mei = await w.person({ credit: 500 });
    const o = await w.placed(mei);
    await w.accept(o.id);
    const { id } = await w.one<{ id: string }>("SELECT id FROM order_items WHERE order_id = $1", [o.id]);
    for (let i = 0; i < 4; i++) {
      expect(await w.balance(mei)).toEqual([0, 0]);
      await issueMerchantRefund(w.board, owner, { orderId: o.id, expectedVersion: await w.version(o.id), want: { lines: [{ order_item_id: id, quantity: 1 }] }, reason: "QUALITY", recentAuthAt: w.h.clock.now() });
      await w.settle();
    }
    const { sum, n } = await w.one<{ sum: number; n: number }>("SELECT sum(amount_cents)::int AS sum, count(*)::int AS n FROM refunds WHERE order_id = $1", [o.id]);
    expect([sum, n]).toEqual([Math.floor((2825 * 2438) / 2938), 4]);
    expect([await w.balance(mei), await status(o.checkoutId)]).toEqual([[500, 0], "RETURNED"]);
    await w.refund(o.id, 2438 - sum);
    expect([await w.balance(mei), await w.owed()]).toEqual([[500, 0], 387 - 500]);
  });

  it("a chosen dish is worth its share of what the card paid", async () => {
    const o = await w.placed(await w.person({ credit: 500 }));
    await w.accept(o.id);
    const { id } = await w.one<{ id: string }>("SELECT id FROM order_items WHERE order_id = $1", [o.id]);
    const want = { lines: [{ order_item_id: id, quantity: 4 }] };
    const cash = Math.floor((2825 * 2438) / 2938);
    expect((await previewMerchantRefund(w.board, owner, o.id, want)).amount_cents).toBe(cash);
    await issueMerchantRefund(w.board, owner, { orderId: o.id, expectedVersion: await w.version(o.id), want, reason: "QUALITY", recentAuthAt: w.h.clock.now() });
    const { allocation } = await w.one<{ allocation: Record<string, string> }>("SELECT allocation FROM refunds WHERE order_id = $1", [o.id]);
    expect(Object.values(allocation).reduce((n, c) => n + Number(c), 0)).toBe(cash);
    await w.settle();
  });

  it("the same credit refunded in full a second time ends, and staff hear about it", async () => {
    const mei = await w.person({ credit: 500 });
    for (const end of ["RETURNED", "ENDED"]) {
      const o = await w.placed(mei);
      expect(o.credit).toBe(500);
      await w.accept(o.id);
      await w.refund(o.id, 2438);
      expect(await status(o.checkoutId)).toBe(end);
    }
    expect([await w.balance(mei), (await cases("CREDIT_REPEAT")).length]).toEqual([[0, 0], 1]);
  });

  it("EC-265: an order that repaid a debt is canceled: our fee goes back and the debt is owed again", async () => {
    await clean();
    await w.accept((await w.placed(await w.person({ credit: 500 }))).id);
    const o = await w.placed(null);
    await w.accept(o.id);
    expect([await w.owed(), (await paid(o.id)).fee]).toEqual([387 - 112, 1]);
    await cannotFulfil(w.board, owner, { orderId: o.id, expectedVersion: await w.version(o.id), reason: "OTHER", recentAuthAt: w.h.clock.now() });
    await w.settle();
    expect(await w.owed()).toBe(387);
    expect(await w.one("SELECT amount_cents::int AS a, refund_application_fee_cents::int AS fee, status FROM refunds WHERE order_id = $1", [o.id])).toEqual({ a: 2938, fee: 1, status: "SUCCEEDED" });
  });

  it("our own mistake: the restaurant keeps what we owe it, and we pay the rest", async () => {
    await clean();
    const o = await w.placed(await w.person({ credit: 500 }));
    await w.accept(o.id);
    await issueStaffRefund(admin(), support(), { orderId: o.id, expectedVersion: await w.version(o.id), want: { amount_cents: 2438 }, reason: "OTHER", fault: "PLATFORM", note: "our bug" });
    await w.settle();
    expect(await w.owed()).toBe(387);
    expect(await w.one("SELECT platform_credit_cents::int AS credit FROM refunds WHERE order_id = $1", [o.id])).toEqual({ credit: 2438 });
  });

  it("a lost dispute takes back what we owe and ends the credit; an open one changes nothing yet", async () => {
    await clean();
    const mei = await w.person({ credit: 500 });
    const o = await w.placed(mei);
    await w.accept(o.id);
    const p = await w.one<{ pi: string; account: string }>("SELECT payment_intent_id AS pi, stripe_account_id AS account FROM payments WHERE order_id = $1", [o.id]);
    const news = (s: string) => onDispute(w.h.sys, "dp_credit_1", p.pi, p.account, { amountCents: 2438, reason: "fraudulent", status: s, evidenceDueBy: null });
    await news("needs_response");
    expect([await w.owed(), await status(o.checkoutId)]).toEqual([387, "SPENT"]);
    await news("lost");
    await news("lost");
    expect([await w.owed(), await status(o.checkoutId), await w.balance(mei)]).toEqual([387 - 500, "ENDED", [0, 0]]);
  });

  it("random orders, removed dishes, failures and refunds, in any order: every balance still adds up (afterEach) and no credit is made", async () => {
    const people = await Promise.all(Array.from({ length: 3 }, () => w.person({ credit: 700 })));
    let seed = 7;
    const next = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    for (let i = 0; i < 14; i++) {
      w.h.clock.advance(60_000);
      const who = people[next(3)] as string;
      const o = await w.placed(who, 3 + next(4));
      if (next(5) === 0) { w.h.clock.advance(11 * 60_000); await w.settle(); continue; }
      await w.accept(o.id);
      for (let left = o.total, n = next(3); n > 0 && left > 0; n--) {
        const cents = next(2) === 0 ? left : 1 + next(left);
        await w.refund(o.id, cents);
        left -= cents;
      }
    }
    for (const id of people) {
      const { earned, now } = await w.one<{ earned: number; now: number }>(
        "SELECT (SELECT sum(available_delta_cents) FROM credit_entries WHERE user_id = $1 AND kind = 'EARN')::int AS earned, (SELECT available_cents + reserved_cents FROM credit_accounts WHERE user_id = $1) AS now", [id]);
      expect(now).toBeLessThanOrEqual(earned);
    }
    expect((await w.one<{ bad: number }>(`SELECT count(*)::int AS bad FROM orders o JOIN payments p ON p.order_id = o.id JOIN quotes q ON q.id = o.quote_id JOIN order_credits c ON c.order_id = o.id
      WHERE p.status = 'CAPTURED' AND o.store_id = $1 AND p.amount_captured_cents + c.spent_cents <> o.total_cents + o.credit_cents`, [STORE])).bad).toBe(0);
  });
});

describe("what the restaurant sees (EC-264)", () => {
  it("the statement and the finance page agree: used, owed, repaid, paid by e-Transfer, balance; and Stripe's fee matches the lowered one", async () => {
    const month = "2027-01";
    const read = () => readStoreCredits(w.h.deps, owner, STORE, month);
    await clean();
    const before = await read();
    await w.accept((await w.placed(await w.person({ credit: 500 }))).id);
    await w.accept((await w.placed(null)).id);
    const page = await read();
    expect([page.used_cents - before.used_cents, page.owed_cents - before.owed_cents, page.repaid_cents - before.repaid_cents, page.balance_cents]).toEqual([500, 387, 112, 275]);
    await clean();
    const after = await read();
    expect([after.balance_cents, after.paid_out_cents - page.paid_out_cents, after.payments[0]?.cents]).toEqual([0, 275, 275]);
    expect(after.opening_cents + after.owed_cents - after.repaid_cents - after.paid_out_cents).toBe(after.balance_cents);
    const rows = (await readStatement(w.h.deps, owner, STORE, month)).csv.replace("\uFEFF", "").trim().split("\r\n").map((r) => r.split(","));
    expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    const col = (name: string) => rows[0]?.indexOf(name) ?? -1;
    const line = (label: string) => rows.find((r) => r[1] === label) ?? [];
    const cents = (x: string | undefined) => Math.round(Number(x) * 100);
    expect(cents(line("TOTAL")[col("djl_credit_used")])).toBe(after.used_cents);
    expect(cents(line("DJL CREDITS PAID BY E-TRANSFER")[col("djl_credit_owed")])).toBe(-after.paid_out_cents);
    expect(line("DJL CREDITS OWED AT END")[col("djl_credit_owed")]).toBe("0.00");
    await reconcileFeesForDay(w.h.sys, w.h.clock.now());
    expect(await w.all("SELECT kind, note FROM reconciliation_items WHERE kind IN ('APP_FEE_MISMATCH', 'MISSING_APP_FEE')")).toEqual([]);
    await expect(readStoreCredits(w.h.deps, { ...owner, roleFor: () => null }, STORE, month)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(asActor(w.db, { kind: "merchant_user", userId: owner.userId, merchantIds: owner.merchantIds }, (tx) => tx.query("SELECT created_by FROM store_credit_entries"))).rejects.toThrow("permission denied");
  });
});
