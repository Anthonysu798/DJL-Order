// Stripe adapter without network: asserts the exact params and request options sent to the SDK (04 §2, §4, §6, §7).
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import type { CheckoutSessionRequest } from "../types.ts";
import { ACCOUNT, fakeStripeClient, PI, SESSION } from "./fakeStripeClient.test-support.ts";
import { checkoutSessionParams } from "./checkoutSessionParams.ts";
import { StripePaymentsAdapter } from "./StripePaymentsAdapter.ts";

const CONFIG = { apiKey: "rk_test_fake", publishableKey: "pk_test_fake", webhookSecret: "whsec_snap", thinWebhookSecret: "whsec_thin" };
const ACCT = "acct_test_1";

function setup() {
  const client = fakeStripeClient();
  return { client, pay: new StripePaymentsAdapter(CONFIG, client) };
}

const req: CheckoutSessionRequest = {
  accountId: ACCT, checkoutId: "chk_1", quoteId: "qte_1", storeId: "str_1",
  lines: [{ name: "Bubble tea", unitAmountCents: 595, quantity: 2 }, { name: "Service fee", unitAmountCents: 324, quantity: 1 }],
  totalCents: 1514, applicationFeeCents: 300, statementDescriptorSuffix: "MAPLE TEA", customerEmail: "guest@example.test",
  returnUrl: "https://maple.test/checkout/chk_1", expiresAt: new Date("2026-12-21T18:30:00Z"), env: "ci",
};

describe("StripePaymentsAdapter checkout session", () => {
  it("creates a direct-charge Elements session with manual capture on the connected account", async () => {
    const { client, pay } = setup();
    expect(await pay.createCheckoutSession(req, "cs:chk_1:1")).toEqual({
      id: SESSION.id, clientSecret: SESSION.client_secret, expiresAt: new Date(SESSION.expires_at * 1000), livemode: false,
    });
    const [params, options] = client.checkout.sessions.create.mock.calls[0] ?? [];
    expect(options).toEqual({ stripeAccount: ACCT, idempotencyKey: "cs:chk_1:1" });
    expect(params).toMatchObject({
      mode: "payment", ui_mode: "elements", currency: "cad", customer_email: "guest@example.test",
      expires_at: Math.floor(req.expiresAt.getTime() / 1000), return_url: req.returnUrl,
      metadata: { checkout_id: "chk_1", quote_id: "qte_1" },
      payment_method_options: { card: { request_three_d_secure: "automatic" } },
      payment_intent_data: {
        capture_method: "manual", application_fee_amount: 300, statement_descriptor_suffix: "MAPLE TEA",
        metadata: { checkout_id: "chk_1", quote_id: "qte_1", store_id: "str_1", env: "ci" },
      },
      line_items: [
        { quantity: 2, price_data: { currency: "cad", unit_amount: 595, product_data: { name: "Bubble tea" } } },
        { quantity: 1, price_data: { currency: "cad", unit_amount: 324, product_data: { name: "Service fee" } } },
      ],
    });
    expect(params).not.toHaveProperty("payment_method_types");
    expect(params?.integration_identifier).toMatch(/^maple_checkout_[a-z]{8}$/);
    // CHK-003 / review M1: a same-key retry must send byte-identical params, or Stripe refuses the replay.
    expect(checkoutSessionParams(req)).toEqual(checkoutSessionParams(req));
  });

  it("omits optional fields when null and refuses lines that do not sum to the total without calling Stripe", async () => {
    const { client, pay } = setup();
    await pay.createCheckoutSession({ ...req, statementDescriptorSuffix: null, customerEmail: null }, "k");
    const [params] = client.checkout.sessions.create.mock.calls[0] ?? [];
    expect(params).not.toHaveProperty("customer_email");
    expect(params?.payment_intent_data).not.toHaveProperty("statement_descriptor_suffix");
    await expect(pay.createCheckoutSession({ ...req, totalCents: 1513 }, "k2")).rejects.toMatchObject({ kind: "INVALID_REQUEST" });
    expect(client.checkout.sessions.create).toHaveBeenCalledTimes(1);
  });

  it("expire: already-complete session returns complete instead of throwing (04 §4)", async () => {
    const { client, pay } = setup();
    client.checkout.sessions.expire.mockRejectedValueOnce(new Stripe.errors.StripeInvalidRequestError({ statusCode: 400, message: "not expirable" }));
    client.checkout.sessions.retrieve.mockResolvedValueOnce({ ...SESSION, status: "complete", payment_intent: "pi_test_1" });
    expect(await pay.expireCheckoutSession("cs_test_1", ACCT)).toEqual({ status: "complete" });
    expect(client.checkout.sessions.expire.mock.calls[0]?.[2]).toEqual({ stripeAccount: ACCT, idempotencyKey: "expire:cs_test_1" });
    client.checkout.sessions.expire.mockRejectedValueOnce(new Stripe.errors.StripeInvalidRequestError({ statusCode: 400 }));
    client.checkout.sessions.retrieve.mockResolvedValueOnce({ ...SESSION, status: "expired" });
    expect(await pay.expireCheckoutSession("cs_test_1", ACCT)).toEqual({ status: "expired" });
  });

  it("expire: a timeout stays UNKNOWN_OUTCOME (no retrieve-and-guess)", async () => {
    const { client, pay } = setup();
    client.checkout.sessions.expire.mockRejectedValueOnce(new Stripe.errors.StripeConnectionError({ message: "timeout" }));
    await expect(pay.expireCheckoutSession("cs_test_1", ACCT)).rejects.toMatchObject({ kind: "UNKNOWN_OUTCOME" });
    expect(client.checkout.sessions.retrieve).not.toHaveBeenCalled();
  });
});

describe("StripePaymentsAdapter payment intents and refunds", () => {
  it("capture sends amount_to_capture + application_fee_amount with stripeAccount and idempotencyKey", async () => {
    const { client, pay } = setup();
    await pay.capture({ paymentIntentId: "pi_test_1", accountId: ACCT, amountCents: 919, applicationFeeCents: 300 }, "capture:ord_1");
    expect(client.paymentIntents.capture).toHaveBeenCalledWith("pi_test_1", { amount_to_capture: 919, application_fee_amount: 300, expand: ["latest_charge"] }, { stripeAccount: ACCT, idempotencyKey: "capture:ord_1" });
    await pay.capture({ paymentIntentId: "pi_test_1", accountId: ACCT }, "capture:ord_2");
    expect(client.paymentIntents.capture.mock.calls[1]?.[1]).toEqual({ expand: ["latest_charge"] });
  });

  it("cancel sends cancellation_reason with stripeAccount and idempotencyKey", async () => {
    const { client, pay } = setup();
    expect((await pay.cancelAuthorization({ paymentIntentId: "pi_test_1", accountId: ACCT, reason: "abandoned" }, "void:ord_1")).status).toBe("canceled");
    expect(client.paymentIntents.cancel).toHaveBeenCalledWith("pi_test_1", { cancellation_reason: "abandoned", expand: ["latest_charge"] }, { stripeAccount: ACCT, idempotencyKey: "void:ord_1" });
  });

  it("maps a PaymentIntent: charge id, expanded application fee id, decline code before error code", async () => {
    const { client, pay } = setup();
    client.paymentIntents.retrieve.mockResolvedValueOnce({
      ...PI, latest_charge: { id: "ch_9", application_fee: { id: "fee_9" }, payment_method_details: { card: { capture_before: 1_800_000_000, brand: "visa", last4: "4242" } } }, last_payment_error: { code: "card_declined", decline_code: "insufficient_funds" },
    });
    expect(await pay.retrievePaymentIntent("pi_test_1", ACCT)).toEqual({
      id: "pi_test_1", accountId: ACCT, status: "requires_capture", amountCents: 1514, amountCapturableCents: 1514, amountReceivedCents: 0,
      currency: "cad", metadata: { checkout_id: "chk_1" }, latestChargeId: "ch_9", captureBefore: new Date(1_800_000_000_000), card: { brand: "visa", last4: "4242" }, applicationFeeId: "fee_9", lastErrorCode: "insufficient_funds",
    });
    expect(client.paymentIntents.retrieve).toHaveBeenCalledWith("pi_test_1", { expand: ["latest_charge"] }, { stripeAccount: ACCT });
    client.paymentIntents.retrieve.mockResolvedValueOnce({ ...PI, latest_charge: "ch_s", last_payment_error: { code: "expired_card" } });
    expect(await pay.retrievePaymentIntent("pi_test_1", ACCT)).toMatchObject({ latestChargeId: "ch_s", card: null, applicationFeeId: null, lastErrorCode: "expired_card" });
  });

  it("refund passes metadata.refund_id and never refund_application_fee", async () => {
    const { client, pay } = setup();
    expect(await pay.refund({ paymentIntentId: "pi_test_1", accountId: ACCT, amountCents: 500, refundId: "rfd_1", reason: null }, "refund:rfd_1"))
      .toEqual({ providerRefundId: "re_test_1", status: "succeeded", amountCents: 500, refundId: "rfd_1" });
    const [params, options] = client.refunds.create.mock.calls[0] ?? [];
    expect(params).toEqual({ payment_intent: "pi_test_1", amount: 500, metadata: { refund_id: "rfd_1" } });
    expect(params).not.toHaveProperty("refund_application_fee");
    expect(options).toEqual({ stripeAccount: ACCT, idempotencyKey: "refund:rfd_1" });
  });

  it("listRefunds pages through refunds of the PI on the connected account", async () => {
    const { client, pay } = setup();
    client.refunds.list
      .mockResolvedValueOnce({ data: [{ id: "re_1", status: "pending", amount: 100, metadata: { refund_id: "rfd_1" } }], has_more: true })
      .mockResolvedValueOnce({ data: [{ id: "re_2", status: null, amount: 200, metadata: null }], has_more: false });
    expect(await pay.listRefunds("pi_test_1", ACCT)).toEqual([
      { providerRefundId: "re_1", status: "pending", amountCents: 100, refundId: "rfd_1" },
      { providerRefundId: "re_2", status: "pending", amountCents: 200, refundId: null },
    ]);
    expect(client.refunds.list.mock.calls[1]).toEqual([{ payment_intent: "pi_test_1", limit: 100, starting_after: "re_1" }, { stripeAccount: ACCT }]);
  });

  it("application fee refund is a platform call (no stripeAccount) with an idempotency key", async () => {
    const { client, pay } = setup();
    expect(await pay.refundApplicationFee({ applicationFeeId: "fee_1", amountCents: 150, refundId: "rfd_1" }, "appfee-refund:rfd_1")).toEqual({ id: "fr_test_1" });
    expect(client.applicationFees.createRefund).toHaveBeenCalledWith("fee_1", { amount: 150, metadata: { refund_id: "rfd_1" } }, { idempotencyKey: "appfee-refund:rfd_1" });
  });
});

describe("StripePaymentsAdapter application fees (04 §11)", () => {
  it("lists platform fees by created range with the charge expanded, paging, no stripeAccount", async () => {
    const { client, pay } = setup();
    client.applicationFees.list
      .mockResolvedValueOnce({ data: [{ id: "fee_1", account: "acct_1", amount: 120, amount_refunded: 0, created: 1_800_000_000, livemode: false, charge: { id: "ch_1", payment_intent: "pi_1" } }], has_more: true })
      .mockResolvedValueOnce({ data: [{ id: "fee_2", account: { id: "acct_2" }, amount: 80, amount_refunded: 80, created: 1_800_000_100, livemode: false, charge: "ch_2" }], has_more: false });
    const fees = await pay.listApplicationFees({ from: new Date(1_800_000_000_000), to: new Date(1_800_086_400_000) });
    expect(fees.map((f) => [f.feeId, f.accountId, f.paymentIntentId, f.amountCents, f.refundedCents])).toEqual([
      ["fee_1", "acct_1", "pi_1", 120, 0], ["fee_2", "acct_2", null, 80, 80],
    ]);
    expect(client.applicationFees.list.mock.calls[0]).toEqual([{ created: { gte: 1_800_000_000, lt: 1_800_086_400 }, limit: 100, expand: ["data.charge"] }]);
    expect(client.applicationFees.list.mock.calls[1]?.[0]).toMatchObject({ starting_after: "fee_1" });
  });
});

describe("StripePaymentsAdapter accounts", () => {
  it("creates an Accounts v2 merchant with Stripe-owned fees/losses and the full dashboard", async () => {
    const { client, pay } = setup();
    expect(await pay.createConnectedAccount({ merchantId: "mrc_1", displayName: "Tea House", contactEmail: "owner@example.test" }, "acct:mrc_1")).toEqual({ accountId: ACCOUNT.id });
    const [params, options] = client.v2.core.accounts.create.mock.calls[0] ?? [];
    expect(options).toEqual({ idempotencyKey: "acct:mrc_1" });
    expect(params).toMatchObject({
      contact_email: "owner@example.test", display_name: "Tea House", dashboard: "full", identity: { country: "ca" },
      configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
      defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } }, metadata: { merchant_id: "mrc_1" },
    });
    expect(params?.include).toEqual(expect.arrayContaining(["configuration.merchant", "requirements"]));
  });

  it.each([
    ["active", "active"], ["pending", "pending"], ["restricted", "inactive"], ["rejected", "inactive"], ["unsupported", "inactive"], [undefined, "none"],
  ] as const)("readiness: card_payments %s → %s", async (status, expected) => {
    const { client, pay } = setup();
    client.v2.core.accounts.retrieve.mockResolvedValueOnce({
      id: ACCT,
      configuration: status === undefined ? null : { merchant: { capabilities: { card_payments: { status } } } },
      requirements: { entries: [
        { description: "representative.verification.document", minimum_deadline: { status: "currently_due" } },
        { description: "business_profile.url", minimum_deadline: { status: "past_due" } },
        { description: "company.tax_id", minimum_deadline: { status: "eventually_due" } },
      ] },
    });
    expect(await pay.accountReadiness(ACCT)).toEqual({ cardPayments: expected, requirementsDue: ["representative.verification.document", "business_profile.url"] });
    expect(client.v2.core.accounts.retrieve).toHaveBeenCalledWith(ACCT, { include: ["configuration.merchant", "requirements"] }, {});
  });

  it("account session enables only the requested components", async () => {
    const { client, pay } = setup();
    await pay.createAccountSession(ACCT, ["account_onboarding", "notification_banner"]);
    const [params] = client.accountSessions.create.mock.calls[0] ?? [];
    expect(params?.account).toBe(ACCT);
    expect(Object.keys(params?.components ?? {}).sort()).toEqual(["account_onboarding", "notification_banner"]);
    expect(params?.components.account_onboarding?.enabled).toBe(true);
  });

  it("payment method domain is registered on the connected account; enabled follows apple_pay status", async () => {
    const { client, pay } = setup();
    expect(await pay.registerPaymentMethodDomain(ACCT, "checkout.maple.test", "pmd:acct_test_1")).toEqual({ enabled: true });
    expect(client.paymentMethodDomains.create).toHaveBeenCalledWith({ domain_name: "checkout.maple.test", enabled: true }, { stripeAccount: ACCT, idempotencyKey: "pmd:acct_test_1" });
    client.paymentMethodDomains.create.mockResolvedValueOnce({ apple_pay: { status: "inactive" } });
    expect(await pay.registerPaymentMethodDomain(ACCT, "checkout.maple.test", "pmd:2")).toEqual({ enabled: false });
  });
});

describe("StripePaymentsAdapter webhooks", () => {
  it("verifies snapshot events with a 300 s tolerance and maps the object", () => {
    const { client, pay } = setup();
    client.webhooks.constructEvent.mockReturnValueOnce({ id: "evt_1", type: "checkout.session.completed", account: ACCT, created: 1_798_000_000, livemode: false, data: { object: { id: "cs_test_1", object: "checkout.session" } } });
    expect(pay.verifyWebhook("{}", "t=1,v1=x")).toEqual({
      id: "evt_1", type: "checkout.session.completed", account: ACCT, objectId: "cs_test_1", objectType: "checkout.session", livemode: false, createdAt: new Date(1_798_000_000_000),
    });
    expect(client.webhooks.constructEvent).toHaveBeenCalledWith("{}", "t=1,v1=x", "whsec_snap", 300);
  });

  it("signature failure → SIGNATURE (snapshot and thin)", () => {
    const { client, pay } = setup();
    client.webhooks.constructEvent.mockImplementationOnce(() => { throw new Stripe.errors.StripeSignatureVerificationError("h", "p", { message: "bad" }); });
    expect(() => pay.verifyWebhook("{}", "bad")).toThrow(expect.objectContaining({ kind: "SIGNATURE" }));
    client.parseEventNotification.mockImplementationOnce(() => { throw new Error("bad"); });
    expect(() => pay.verifyThinEvent("{}", "bad")).toThrow(expect.objectContaining({ kind: "SIGNATURE" }));
  });

  it("verifies thin events with their own secret and maps related_object", () => {
    const { client, pay } = setup();
    client.parseEventNotification.mockReturnValueOnce({ id: "evt_t", type: "v2.core.account[configuration.merchant].capability_status_updated", created: "2026-12-21T18:00:00.000Z", livemode: false, related_object: { id: ACCT, type: "v2.core.account" } });
    expect(pay.verifyThinEvent("{}", "sig")).toEqual({ id: "evt_t", type: "v2.core.account[configuration.merchant].capability_status_updated", relatedObjectId: ACCT, livemode: false, createdAt: new Date("2026-12-21T18:00:00Z") });
    expect(client.parseEventNotification).toHaveBeenCalledWith("{}", "sig", "whsec_thin", 300);
  });

  it("refuses a non-restricted key even with an injected client", () => {
    expect(() => new StripePaymentsAdapter({ ...CONFIG, apiKey: "sk_test_x" }, fakeStripeClient())).toThrow(expect.objectContaining({ kind: "AUTH" }));
  });
});
