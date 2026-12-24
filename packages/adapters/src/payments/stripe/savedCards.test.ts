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

  it("confirms the card itself, for a customer who will be there when it is used, and gives no secret back", async () => {
    const { client, pay } = setup();
    const saved = await pay.saveCard("cus_test_1", "ctoken_1", "k2");
    expect(saved).toEqual({
      kind: "SAVED", livemode: false, checkedAt: new Date(SETUP.created * 1000),
      card: { methodId: "pm_test_1", customerId: "cus_test_1", brand: "visa", last4: "4242", expMonth: 12, expYear: 2030, fingerprint: "fp_1" },
    });
    expect(client.setupIntents.create).toHaveBeenCalledWith({
      customer: "cus_test_1", confirmation_token: "ctoken_1", confirm: true, allowed_payment_method_types: ["card"], usage: "on_session", expand: ["payment_method"],
    }, { idempotencyKey: "k2" });
  });

  it("a refusal and a bank that wants the person are answers; anything unclear is not a saved card", async () => {
    const { client, pay } = setup();
    const answers = (status: string) => client.setupIntents.create.mockResolvedValueOnce({ ...SETUP, status, payment_method: PM } as typeof SETUP);
    answers("requires_action");
    expect(await pay.saveCard("cus_test_1", "ctoken_1", "a")).toEqual({ kind: "REFUSED", reason: "BANK_CHECK" });
    client.setupIntents.create.mockRejectedValueOnce(new Stripe.errors.StripeCardError({ message: "x", type: "card_error", code: "card_declined", decline_code: "stolen_card", statusCode: 402 } as never));
    expect(await pay.saveCard("cus_test_1", "ctoken_1", "b")).toEqual({ kind: "REFUSED", reason: "DECLINED" });
    answers("processing");
    await expect(pay.saveCard("cus_test_1", "ctoken_1", "c")).rejects.toMatchObject({ kind: "UNKNOWN_OUTCOME" });
    client.setupIntents.create.mockResolvedValueOnce({ ...SETUP, status: "succeeded", payment_method: null });
    await expect(pay.saveCard("cus_test_1", "ctoken_1", "d")).rejects.toMatchObject({ kind: "INVALID_STATE" });
  });

  it("lists what Stripe keeps for a customer; a customer that is gone has nothing", async () => {
    const { client, pay } = setup();
    expect(await pay.listCards("cus_test_1")).toEqual([{ methodId: "pm_test_1", createdAt: new Date(1_798_000_000_000) }]);
    expect(client.paymentMethods.list).toHaveBeenCalledWith({ customer: "cus_test_1", type: "card", limit: 100 }, {});
    client.paymentMethods.list.mockRejectedValueOnce(new Stripe.errors.StripeInvalidRequestError({ message: "x", type: "invalid_request_error", code: "resource_missing", statusCode: 404 } as never));
    expect(await pay.listCards("cus_gone")).toEqual([]);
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
