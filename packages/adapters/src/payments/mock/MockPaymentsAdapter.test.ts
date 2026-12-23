// The mock twin behaves like Stripe for every port method (04 §4–§7, §12 scenarios 1, 2, 5, 9, 12, 14).
import { describe, expect, it } from "vitest";
import type { CheckoutSessionRequest } from "../types.ts";
import { MockPaymentsAdapter } from "./MockPaymentsAdapter.ts";

const NOW = new Date("2026-12-21T18:00:00Z");
const clock = () => NOW;
const ACCT = "acct_mock_seed_store1";

function request(overrides: Partial<CheckoutSessionRequest> = {}): CheckoutSessionRequest {
  return {
    accountId: ACCT, checkoutId: "chk_1", quoteId: "qte_1", storeId: "str_1",
    lines: [{ name: "Bubble tea", unitAmountCents: 595, quantity: 2 }, { name: "Service fee", unitAmountCents: 150, quantity: 1 }, { name: "HST 13%", unitAmountCents: 174, quantity: 1 }],
    totalCents: 1514, applicationFeeCents: 300, statementDescriptorSuffix: "MAPLE TEA", customerEmail: "guest@example.test",
    returnUrl: "https://maple.test/checkout/chk_1", expiresAt: new Date(NOW.getTime() + 30 * 60_000), env: "ci", ...overrides,
  };
}

async function authorized(pay = new MockPaymentsAdapter({ clock })) {
  const session = await pay.createCheckoutSession(request(), "cs:chk_1:1");
  const events = pay.simulateConfirm(session.clientSecret, "authorize");
  const state = await pay.retrieveCheckoutSession(session.id, ACCT);
  if (!state.paymentIntentId) throw new Error("no PI");
  return { pay, session, events, piId: state.paymentIntentId };
}

describe("MockPaymentsAdapter checkout", () => {
  it("creates an open session with a cs_mock id, client secret and livemode false", async () => {
    const pay = new MockPaymentsAdapter({ clock });
    const s = await pay.createCheckoutSession(request(), "cs:chk_1:1");
    expect(s.id).toMatch(/^cs_mock_/);
    expect(s.clientSecret).toMatch(new RegExp(`^${s.id}_secret_[0-9a-f]+$`));
    expect(s.livemode).toBe(false);
    expect(s.expiresAt).toEqual(new Date(NOW.getTime() + 30 * 60_000));
    expect(await pay.retrieveCheckoutSession(s.id, ACCT)).toEqual({ id: s.id, accountId: ACCT, status: "open", paymentIntentId: null, metadata: { checkout_id: "chk_1", quote_id: "qte_1" } });
  });

  it("refuses lines that do not sum to the total before touching state", async () => {
    const pay = new MockPaymentsAdapter({ clock });
    await expect(pay.createCheckoutSession(request({ totalCents: 1515 }), "k")).rejects.toMatchObject({ kind: "INVALID_REQUEST" });
    expect(pay.store.read().sessions).toEqual({});
  });

  it("authorize → PI requires_capture, session complete, emits completed + amount_capturable_updated", async () => {
    const { pay, events, piId, session } = await authorized();
    expect(events.map((e) => e.type)).toEqual(["checkout.session.completed", "payment_intent.amount_capturable_updated"]);
    expect(events[0]).toMatchObject({ object: "event", account: ACCT, livemode: false, data: { object: { id: session.id, object: "checkout.session", payment_intent: piId } } });
    expect(await pay.retrievePaymentIntent(piId, ACCT)).toMatchObject({
      id: expect.stringMatching(/^pi_mock_/), status: "requires_capture", amountCents: 1514, amountCapturableCents: 1514, amountReceivedCents: 0, currency: "cad",
      metadata: { checkout_id: "chk_1", quote_id: "qte_1", store_id: "str_1", env: "ci" }, latestChargeId: expect.stringMatching(/^ch_mock_/),
    });
  });

  it("decline (scenario 12) keeps the PI in requires_payment_method with card_declined and the session open", async () => {
    const pay = new MockPaymentsAdapter({ clock });
    const s = await pay.createCheckoutSession(request(), "cs:chk_1:1");
    const [event] = pay.simulateConfirm(s.clientSecret, "decline");
    expect(event?.type).toBe("payment_intent.payment_failed");
    const state = await pay.retrieveCheckoutSession(s.id, ACCT);
    expect(state.status).toBe("open");
    expect(await pay.retrievePaymentIntent(state.paymentIntentId ?? "", ACCT)).toMatchObject({ status: "requires_payment_method", lastErrorCode: "card_declined" });
    pay.simulateConfirm(s.clientSecret, "authorize");
    expect(await pay.retrievePaymentIntent(state.paymentIntentId ?? "", ACCT)).toMatchObject({ status: "requires_capture", lastErrorCode: null });
  });

  it("expire on an open session expires it; on a completed one returns complete instead of throwing (04 §4)", async () => {
    const pay = new MockPaymentsAdapter({ clock });
    const open = await pay.createCheckoutSession(request(), "cs:a");
    expect(await pay.expireCheckoutSession(open.id, ACCT)).toEqual({ status: "expired" });
    expect(await pay.expireCheckoutSession(open.id, ACCT)).toEqual({ status: "expired" });
    expect(() => pay.simulateConfirm(open.clientSecret, "authorize")).toThrow(expect.objectContaining({ kind: "INVALID_STATE" }));
    const { session } = await authorized(pay);
    expect(await pay.expireCheckoutSession(session.id, ACCT)).toEqual({ status: "complete" });
  });

  it("simulateExpire returns checkout.session.expired once, and a session past expires_at reads as expired", async () => {
    let now = NOW;
    const pay = new MockPaymentsAdapter({ clock: () => now });
    const s = await pay.createCheckoutSession(request(), "cs:a");
    expect(pay.simulateExpire(s.id)).toMatchObject({ type: "checkout.session.expired", data: { object: { id: s.id, status: "expired" } } });
    expect(pay.simulateExpire(s.id)).toBeNull();
    const late = await pay.createCheckoutSession(request(), "cs:b");
    now = new Date(NOW.getTime() + 31 * 60_000);
    expect((await pay.retrieveCheckoutSession(late.id, ACCT)).status).toBe("expired");
  });

  it("objects are invisible from another account (404, not 403)", async () => {
    const { pay, session, piId } = await authorized();
    await expect(pay.retrieveCheckoutSession(session.id, "acct_mock_other")).rejects.toMatchObject({ kind: "NOT_FOUND" });
    await expect(pay.retrievePaymentIntent(piId, "acct_mock_other")).rejects.toMatchObject({ kind: "NOT_FOUND" });
  });
});

describe("MockPaymentsAdapter capture, cancel, refund", () => {
  it("scenario 1: full capture → succeeded with an application fee", async () => {
    const { pay, piId } = await authorized();
    const pi = await pay.capture({ paymentIntentId: piId, accountId: ACCT }, "capture:ord_1");
    expect(pi).toMatchObject({ status: "succeeded", amountReceivedCents: 1514, amountCapturableCents: 0, applicationFeeId: expect.stringMatching(/^fee_mock_/) });
  });

  it("scenario 5: partial capture releases the rest; a second capture is INVALID_STATE", async () => {
    const { pay, piId } = await authorized();
    const pi = await pay.capture({ paymentIntentId: piId, accountId: ACCT, amountCents: 919, applicationFeeCents: 300 }, "capture:ord_1");
    expect(pi).toMatchObject({ status: "succeeded", amountReceivedCents: 919, amountCapturableCents: 0 });
    await expect(pay.capture({ paymentIntentId: piId, accountId: ACCT, amountCents: 595 }, "capture:ord_1:again"))
      .rejects.toMatchObject({ kind: "INVALID_STATE", providerCode: "payment_intent_unexpected_state" });
  });

  it("refuses capturing more than authorized", async () => {
    const { pay, piId } = await authorized();
    await expect(pay.capture({ paymentIntentId: piId, accountId: ACCT, amountCents: 1515 }, "k")).rejects.toMatchObject({ kind: "INVALID_REQUEST" });
    expect((await pay.retrievePaymentIntent(piId, ACCT)).status).toBe("requires_capture");
  });

  it("scenario 2: cancel voids the authorization; capture after cancel is INVALID_STATE", async () => {
    const { pay, piId } = await authorized();
    expect(await pay.cancelAuthorization({ paymentIntentId: piId, accountId: ACCT, reason: "abandoned" }, "void:ord_1")).toMatchObject({ status: "canceled", amountCapturableCents: 0 });
    await expect(pay.capture({ paymentIntentId: piId, accountId: ACCT }, "capture:ord_1")).rejects.toMatchObject({ kind: "INVALID_STATE" });
    await expect(pay.cancelAuthorization({ paymentIntentId: piId, accountId: ACCT, reason: "abandoned" }, "void:ord_1:b")).rejects.toMatchObject({ kind: "INVALID_STATE" });
  });

  it("refund before capture is INVALID_STATE (void instead, 04 §7.2)", async () => {
    const { pay, piId } = await authorized();
    await expect(pay.refund({ paymentIntentId: piId, accountId: ACCT, amountCents: 100, refundId: "rfd_1", reason: null }, "refund:rfd_1")).rejects.toMatchObject({ kind: "INVALID_STATE" });
  });

  it("scenario 9: partial refund, then the rest; over-refund rejected; list finds refunds by metadata", async () => {
    const { pay, piId } = await authorized();
    await pay.capture({ paymentIntentId: piId, accountId: ACCT }, "capture:ord_1");
    const first = await pay.refund({ paymentIntentId: piId, accountId: ACCT, amountCents: 595, refundId: "rfd_1", reason: "requested_by_customer" }, "refund:rfd_1");
    expect(first).toMatchObject({ providerRefundId: expect.stringMatching(/^re_mock_/), status: "succeeded", amountCents: 595, refundId: "rfd_1" });
    await expect(pay.refund({ paymentIntentId: piId, accountId: ACCT, amountCents: 1000, refundId: "rfd_2", reason: null }, "refund:rfd_2")).rejects.toMatchObject({ kind: "INVALID_REQUEST" });
    await pay.refund({ paymentIntentId: piId, accountId: ACCT, amountCents: 919, refundId: "rfd_3", reason: null }, "refund:rfd_3");
    const listed = await pay.listRefunds(piId, ACCT);
    expect(listed.map((r) => r.refundId)).toEqual(["rfd_1", "rfd_3"]);
    expect(listed.find((r) => r.refundId === "rfd_3")?.amountCents).toBe(919);
  });

  it("application fee refunds in parts up to the fee", async () => {
    const { pay, piId } = await authorized();
    const pi = await pay.capture({ paymentIntentId: piId, accountId: ACCT }, "capture:ord_1");
    const feeId = pi.applicationFeeId ?? "";
    expect(await pay.refundApplicationFee({ applicationFeeId: feeId, amountCents: 200, refundId: "rfd_1" }, "appfee-refund:rfd_1")).toEqual({ id: expect.stringMatching(/^fr_mock_/) });
    await expect(pay.refundApplicationFee({ applicationFeeId: feeId, amountCents: 101, refundId: "rfd_2" }, "appfee-refund:rfd_2")).rejects.toMatchObject({ kind: "INVALID_REQUEST" });
    await expect(pay.refundApplicationFee({ applicationFeeId: "fee_mock_nope", amountCents: 1, refundId: "rfd_3" }, "k")).rejects.toMatchObject({ kind: "NOT_FOUND" });
  });
});

describe("MockPaymentsAdapter idempotency", () => {
  it("same key + same params replays the first result; same key + different params is UNKNOWN_OUTCOME", async () => {
    const pay = new MockPaymentsAdapter({ clock });
    const a = await pay.createCheckoutSession(request(), "cs:chk_1:1");
    const b = await pay.createCheckoutSession(request(), "cs:chk_1:1");
    expect(b).toEqual(a);
    expect(Object.keys(pay.store.read().sessions)).toHaveLength(1);
    await expect(pay.createCheckoutSession(request({ quoteId: "qte_2" }), "cs:chk_1:1")).rejects.toMatchObject({ kind: "UNKNOWN_OUTCOME", providerCode: "idempotency_error" });
  });

  it("a replayed capture returns the original response and does not capture twice", async () => {
    const { pay, piId } = await authorized();
    const first = await pay.capture({ paymentIntentId: piId, accountId: ACCT, amountCents: 1000 }, "capture:ord_1");
    const replay = await pay.capture({ paymentIntentId: piId, accountId: ACCT, amountCents: 1000 }, "capture:ord_1");
    expect(replay).toEqual(first);
    expect(Object.keys(pay.store.read().fees)).toHaveLength(1);
    await expect(pay.capture({ paymentIntentId: piId, accountId: ACCT, amountCents: 999 }, "capture:ord_1")).rejects.toMatchObject({ kind: "UNKNOWN_OUTCOME" });
  });

  it("a replayed refund does not refund twice", async () => {
    const { pay, piId } = await authorized();
    await pay.capture({ paymentIntentId: piId, accountId: ACCT }, "capture:ord_1");
    const req = { paymentIntentId: piId, accountId: ACCT, amountCents: 500, refundId: "rfd_1", reason: null };
    expect(await pay.refund(req, "refund:rfd_1")).toEqual(await pay.refund(req, "refund:rfd_1"));
    expect(await pay.listRefunds(piId, ACCT)).toHaveLength(1);
  });
});

describe("MockPaymentsAdapter accounts", () => {
  it("new accounts are active; '[restricted]' in the display name makes card_payments inactive", async () => {
    const pay = new MockPaymentsAdapter({ clock });
    const { accountId } = await pay.createConnectedAccount({ merchantId: "mrc_1", displayName: "Tea House", contactEmail: "owner@example.test" }, "acct:mrc_1");
    expect(accountId).toMatch(/^acct_mock_/);
    expect(await pay.accountReadiness(accountId)).toEqual({ cardPayments: "active", requirementsDue: [] });
    const r = await pay.createConnectedAccount({ merchantId: "mrc_2", displayName: "Noodles [restricted]", contactEmail: "o@example.test" }, "acct:mrc_2");
    expect(await pay.accountReadiness(r.accountId)).toEqual({ cardPayments: "inactive", requirementsDue: ["representative.verification.document"] });
    await expect(pay.createCheckoutSession(request({ accountId: r.accountId }), "cs:x")).rejects.toMatchObject({ kind: "INVALID_REQUEST" });
    expect(JSON.stringify(pay.store.read())).not.toContain("owner@example.test");
  });

  it("dev-seeded acct_mock_ ids not in the store exist and are active for every call", async () => {
    const pay = new MockPaymentsAdapter({ clock });
    const seeded = "acct_mock_seed_42";
    expect(await pay.accountReadiness(seeded)).toEqual({ cardPayments: "active", requirementsDue: [] });
    expect((await pay.createAccountSession(seeded, ["account_onboarding"])).clientSecret).toMatch(/^accs_mock_/);
    expect(await pay.registerPaymentMethodDomain(seeded, "checkout.maple.test", "pmd:1")).toEqual({ enabled: true });
    const s = await pay.createCheckoutSession(request({ accountId: seeded }), "cs:seed");
    pay.simulateConfirm(s.clientSecret, "authorize");
    const piId = (await pay.retrieveCheckoutSession(s.id, seeded)).paymentIntentId ?? "";
    await pay.capture({ paymentIntentId: piId, accountId: seeded }, "capture:seed");
    expect(await pay.refund({ paymentIntentId: piId, accountId: seeded, amountCents: 100, refundId: "rfd_s", reason: null }, "refund:s")).toMatchObject({ status: "succeeded" });
  });

  it("ids that do not start with acct_mock_ are NOT_FOUND everywhere", async () => {
    const pay = new MockPaymentsAdapter({ clock });
    const bad = "acct_1RealLookingId";
    await expect(pay.accountReadiness(bad)).rejects.toMatchObject({ kind: "NOT_FOUND" });
    await expect(pay.createAccountSession(bad, ["payments"])).rejects.toMatchObject({ kind: "NOT_FOUND" });
    await expect(pay.registerPaymentMethodDomain(bad, "maple.test", "k")).rejects.toMatchObject({ kind: "NOT_FOUND" });
    await expect(pay.createCheckoutSession(request({ accountId: bad }), "k")).rejects.toMatchObject({ kind: "NOT_FOUND" });
    await expect(pay.retrievePaymentIntent("pi_mock_000001", bad)).rejects.toMatchObject({ kind: "NOT_FOUND" });
    await expect(pay.accountReadiness("acct_mock_")).rejects.toMatchObject({ kind: "NOT_FOUND" });
  });

  it("scenario 14: simulateAccountRestricted on a seeded account is remembered; open orders stay capturable", async () => {
    const { pay, piId } = await authorized();
    const thin = pay.simulateAccountRestricted(ACCT);
    expect(thin).toMatchObject({ object: "v2.core.event", type: "v2.core.account[configuration.merchant].capability_status_updated", related_object: { id: ACCT } });
    expect(pay.store.read().accounts[ACCT]?.cardPayments).toBe("restricted");
    expect(await pay.accountReadiness(ACCT)).toEqual({ cardPayments: "inactive", requirementsDue: ["representative.verification.document"] });
    expect(await pay.capture({ paymentIntentId: piId, accountId: ACCT }, "capture:ord_1")).toMatchObject({ status: "succeeded" });
  });
});

describe("MockPaymentsAdapter application fees (04 §11)", () => {
  it("lists the fee created at capture, with its PaymentIntent, by created range", async () => {
    const { pay, piId } = await authorized();
    await pay.capture({ paymentIntentId: piId, accountId: ACCT }, "capture:ord_1");
    const day = { from: new Date("2026-12-21T00:00:00Z"), to: new Date("2026-12-22T00:00:00Z") };
    const fees = await pay.listApplicationFees(day);
    expect(fees).toHaveLength(1);
    expect(fees[0]).toMatchObject({ accountId: ACCT, paymentIntentId: piId, amountCents: 300, refundedCents: 0, livemode: false });
    expect(await pay.listApplicationFees({ from: day.to, to: new Date("2026-12-23T00:00:00Z") })).toEqual([]);
  });
});
