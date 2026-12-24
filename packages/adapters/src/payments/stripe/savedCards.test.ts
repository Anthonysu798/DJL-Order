// Saved cards: exact params sent to Stripe, on the platform account, and what "already gone" means (04 §9).
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { fakeStripeClient, PM, SETUP } from "./fakeStripeClient.test-support.ts";
import { StripePaymentsAdapter } from "./StripePaymentsAdapter.ts";

function setup() {
  const client = fakeStripeClient();
  return { client, pay: new StripePaymentsAdapter({ apiKey: "rk_test_fake", publishableKey: "pk_test_fake" }, client) };
}
const notAttached = () => new Stripe.errors.StripeInvalidRequestError({ message: "x", type: "invalid_request_error", statusCode: 400 } as never);

describe("saved cards on the platform account", () => {
  it("creates a customer that carries our id and nothing about the person", async () => {
    const { client, pay } = setup();
    expect(await pay.createCardCustomer("u1", "k1")).toEqual({ customerId: "cus_test_1", livemode: false });
    expect(client.customers.create).toHaveBeenCalledWith({ metadata: { user_id: "u1" } }, { idempotencyKey: "k1" });
  });

  it("starts a card-only setup for a customer who will be there when it is used", async () => {
    const { client, pay } = setup();
    expect(await pay.startCardSetup("cus_test_1", "k2")).toEqual({ setupId: SETUP.id, clientSecret: SETUP.client_secret });
    expect(client.setupIntents.create).toHaveBeenCalledWith({ customer: "cus_test_1", allowed_payment_method_types: ["card"], usage: "on_session" }, { idempotencyKey: "k2" });
  });

  it("gives the card only once the bank accepted it", async () => {
    const { client, pay } = setup();
    expect((await pay.retrieveCardSetup("seti_test_1")).card).toEqual({ methodId: "pm_test_1", customerId: "cus_test_1", brand: "visa", last4: "4242", expMonth: 12, expYear: 2030, fingerprint: "fp_1" });
    client.setupIntents.retrieve.mockResolvedValueOnce({ ...SETUP, status: "requires_action", payment_method: PM });
    expect(await pay.retrieveCardSetup("seti_test_1")).toMatchObject({ status: "OPEN", card: null });
    client.setupIntents.retrieve.mockResolvedValueOnce({ ...SETUP, status: "succeeded", payment_method: null });
    await expect(pay.retrieveCardSetup("seti_test_1")).rejects.toMatchObject({ kind: "INVALID_STATE" });
  });

  it("closes a setup nobody finished; a finished one is left alone", async () => {
    const { client, pay } = setup();
    await pay.closeCardSetup("seti_test_1");
    expect(client.setupIntents.cancel).toHaveBeenCalledWith("seti_test_1", { cancellation_reason: "abandoned" }, {});
    client.setupIntents.cancel.mockRejectedValueOnce(new Stripe.errors.StripeInvalidRequestError({ message: "x", type: "invalid_request_error", code: "setup_intent_unexpected_state", statusCode: 400 } as never));
    await expect(pay.closeCardSetup("seti_test_1")).resolves.toBeUndefined();
  });

  it("removing a card twice is fine; a card Stripe still holds is not called removed", async () => {
    const { client, pay } = setup();
    client.paymentMethods.detach.mockRejectedValue(notAttached());
    client.paymentMethods.retrieve.mockResolvedValueOnce({ ...PM, customer: null });
    await expect(pay.detachCard("pm_test_1")).resolves.toBeUndefined();
    await expect(pay.detachCard("pm_test_1")).rejects.toMatchObject({ kind: "INVALID_REQUEST" });
  });
});

describe("paying with a kept card", () => {
  const req = { accountId: "acct_1", customerId: "cus_test_1", methodId: "pm_test_1", checkoutId: "chk_1", quoteId: "qte_1", storeId: "str_1", amountCents: 1514, applicationFeeCents: 100, statementDescriptorSuffix: null, env: "ci" };
  const refused = (code: string, decline_code: string) => new Stripe.errors.StripeCardError({ message: "x", type: "card_error", code, decline_code, statusCode: 402 } as never);

  it("copies the card to the restaurant's account and holds the amount there, both with keys made from one key", async () => {
    const { client, pay } = setup();
    expect(await pay.chargeSavedCard(req, "k1")).toMatchObject({ kind: "INTENT", intent: { status: "requires_capture", amountCents: 1514 } });
    expect(client.paymentMethods.create).toHaveBeenCalledWith({ customer: "cus_test_1", payment_method: "pm_test_1" }, { stripeAccount: "acct_1", idempotencyKey: "k1:card" });
    expect(client.paymentIntents.create).toHaveBeenCalledWith({
      amount: 1514, currency: "cad", payment_method: "pm_copy_1", allowed_payment_method_types: ["card"], confirm: true, error_on_requires_action: true,
      capture_method: "manual", application_fee_amount: 100, metadata: { checkout_id: "chk_1", quote_id: "qte_1", store_id: "str_1", env: "ci" }, expand: ["latest_charge"],
    }, { stripeAccount: "acct_1", idempotencyKey: "k1" });
  });

  it("tells a bank check from a refusal, and lets an unknown outcome through as unknown", async () => {
    const { client, pay } = setup();
    client.paymentIntents.create.mockRejectedValueOnce(refused("authentication_required", "authentication_not_handled"));
    expect(await pay.chargeSavedCard(req, "k1")).toEqual({ kind: "REFUSED", reason: "BANK_CHECK", code: "authentication_not_handled" });
    client.paymentIntents.create.mockRejectedValueOnce(refused("card_declined", "insufficient_funds"));
    expect(await pay.chargeSavedCard(req, "k2")).toEqual({ kind: "REFUSED", reason: "DECLINED", code: "insufficient_funds" });
    client.paymentIntents.create.mockRejectedValueOnce(new Stripe.errors.StripeConnectionError({ message: "x" } as never));
    await expect(pay.chargeSavedCard(req, "k3")).rejects.toMatchObject({ kind: "UNKNOWN_OUTCOME" });
  });
});
