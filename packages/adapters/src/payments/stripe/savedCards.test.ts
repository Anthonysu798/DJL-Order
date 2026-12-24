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
