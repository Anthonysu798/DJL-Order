// Saved cards on the platform account (04 §9): Customer + SetupIntent, no stripeAccount header.
// Docs: https://docs.stripe.com/payments/save-and-reuse · https://docs.stripe.com/api/setup_intents/create
//       https://docs.stripe.com/api/payment_methods/detach · https://docs.stripe.com/api/customers/delete
import type { CardSetupState, SavedCardCharge, SavedCardChargeResult } from "../savedCards.ts";
import { PaymentsProviderError } from "../types.ts";
import { callStripe } from "./mapErrors.ts";
import { mapPaymentIntent } from "./mapObjects.ts";
import type { StripeClientLike, StripeSetupIntentLike } from "./stripeClient.ts";

export async function createCardCustomer(client: StripeClientLike, userId: string, idempotencyKey: string): Promise<{ customerId: string; livemode: boolean }> {
  const customer = await callStripe("customers.create", () => client.customers.create({ metadata: { user_id: userId } }, { idempotencyKey }));
  return { customerId: customer.id, livemode: customer.livemode };
}

export async function startCardSetup(client: StripeClientLike, customerId: string, idempotencyKey: string): Promise<{ setupId: string; clientSecret: string }> {
  const setup = await callStripe("setupIntents.create", () => client.setupIntents.create({
    customer: customerId,
    allowed_payment_method_types: ["card"], // only cards can be copied to a restaurant's account
    usage: "on_session", // the person is in the chat and taps Pay each time
  }, { idempotencyKey }));
  if (!setup.client_secret) throw new PaymentsProviderError("UNKNOWN_OUTCOME", "SetupIntent returned without a client secret");
  return { setupId: setup.id, clientSecret: setup.client_secret };
}

export function mapSetup(setup: StripeSetupIntentLike): CardSetupState {
  const customerId = typeof setup.customer === "string" ? setup.customer : setup.customer?.id ?? null;
  const pm = typeof setup.payment_method === "object" ? setup.payment_method : null;
  const card = pm?.card;
  const done = setup.status === "succeeded";
  if (done && (!pm || !card || customerId === null)) throw new PaymentsProviderError("INVALID_STATE", "SetupIntent succeeded without a card");
  return {
    id: setup.id, customerId, livemode: setup.livemode, createdAt: new Date(setup.created * 1000), status: done ? "SUCCEEDED" : setup.status === "canceled" ? "CANCELED" : "OPEN",
    card: done && pm && card && customerId !== null
      ? { methodId: pm.id, customerId, brand: card.brand, last4: card.last4, expMonth: card.exp_month, expYear: card.exp_year, fingerprint: card.fingerprint ?? null }
      : null,
  };
}

export async function retrieveCardSetup(client: StripeClientLike, setupId: string): Promise<CardSetupState> {
  return mapSetup(await callStripe("setupIntents.retrieve", () => client.setupIntents.retrieve(setupId, { expand: ["payment_method"] }, {})));
}

/** https://docs.stripe.com/api/setup_intents/cancel */
export async function closeCardSetup(client: StripeClientLike, setupId: string): Promise<void> {
  try {
    await callStripe("setupIntents.cancel", () => client.setupIntents.cancel(setupId, { cancellation_reason: "abandoned" }, {}));
  } catch (error) {
    if (!(error instanceof PaymentsProviderError) || (error.kind !== "INVALID_STATE" && error.kind !== "NOT_FOUND")) throw error;
  }
}

/** What Stripe says when the bank wants the person to confirm (seen in the sandbox with card 3220, 2026-12-23). */
const BANK_CHECK_CODES: ReadonlySet<string> = new Set(["authentication_required", "authentication_not_handled"]);

/**
 * Copies the card to the restaurant's account, then holds the amount there. No `off_session`: the person is in the chat
 * and has just tapped Pay. A bank check fails the payment at once (`error_on_requires_action`), so nothing stays open.
 * Docs: https://docs.stripe.com/connect/direct-charges-multiple-accounts
 *       https://docs.stripe.com/payments/mobile/save-card-without-authentication
 */
export async function chargeSavedCard(client: StripeClientLike, req: SavedCardCharge, idempotencyKey: string): Promise<SavedCardChargeResult> {
  const stripeAccount = req.accountId;
  try {
    const copy = await callStripe("paymentMethods.create", () =>
      client.paymentMethods.create({ customer: req.customerId, payment_method: req.methodId }, { stripeAccount, idempotencyKey: `${idempotencyKey}:card` }));
    const pi = await callStripe("paymentIntents.create", () => client.paymentIntents.create({
      amount: req.amountCents, currency: "cad", payment_method: copy.id, allowed_payment_method_types: ["card"],
      confirm: true, error_on_requires_action: true, capture_method: "manual", application_fee_amount: req.applicationFeeCents,
      ...(req.statementDescriptorSuffix !== null ? { statement_descriptor_suffix: req.statementDescriptorSuffix } : {}),
      metadata: { checkout_id: req.checkoutId, quote_id: req.quoteId, store_id: req.storeId, env: req.env }, expand: ["latest_charge"],
    }, { stripeAccount, idempotencyKey }));
    return { kind: "INTENT", intent: mapPaymentIntent(pi, stripeAccount) };
  } catch (error) {
    if (!(error instanceof PaymentsProviderError) || error.kind !== "DECLINED") throw error;
    return { kind: "REFUSED", reason: BANK_CHECK_CODES.has(error.providerCode ?? "") ? "BANK_CHECK" : "DECLINED", code: error.providerCode };
  }
}

async function gone(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (error) {
    if (!(error instanceof PaymentsProviderError) || error.kind !== "NOT_FOUND") throw error;
  }
}

/** Stripe answers a card without a customer with a plain 400, so read it back before calling that a failure. */
export async function detachCard(client: StripeClientLike, methodId: string): Promise<void> {
  await gone(async () => {
    try {
      await callStripe("paymentMethods.detach", () => client.paymentMethods.detach(methodId, {}, {}));
    } catch (error) {
      if (!(error instanceof PaymentsProviderError) || error.kind !== "INVALID_REQUEST") throw error;
      const pm = await callStripe("paymentMethods.retrieve", () => client.paymentMethods.retrieve(methodId, {}, {}));
      if (pm.customer) throw error;
    }
  });
}

export async function deleteCardCustomer(client: StripeClientLike, customerId: string): Promise<void> {
  await gone(() => callStripe("customers.del", () => client.customers.del(customerId, {}, {})));
}
