// Saved cards on the platform account (04 §9): Customer + SetupIntent, no stripeAccount header.
// Docs: https://docs.stripe.com/payments/save-and-reuse · https://docs.stripe.com/api/setup_intents/create
//       https://docs.stripe.com/api/payment_methods/detach · https://docs.stripe.com/api/customers/delete
import type { CardSaveResult, SavedCardCharge, SavedCardChargeResult } from "../savedCards.ts";
import { PaymentsProviderError } from "../types.ts";
import { feeParam } from "./feeParam.ts";
import { callStripe } from "./mapErrors.ts";
import { mapPaymentIntent } from "./mapObjects.ts";
import type { StripeClientLike, StripeSetupIntentLike } from "./stripeClient.ts";

/** What Stripe says when the bank wants the person to confirm (seen in the sandbox with card 3220, 2026-12-23). */
const BANK_CHECK_CODES: ReadonlySet<string> = new Set(["authentication_required", "authentication_not_handled"]);

export async function createCardCustomer(client: StripeClientLike, userId: string, idempotencyKey: string): Promise<{ customerId: string; livemode: boolean }> {
  const customer = await callStripe("customers.create", () => client.customers.create({ metadata: { user_id: userId } }, { idempotencyKey }));
  return { customerId: customer.id, livemode: customer.livemode };
}

/** Creates and confirms in one call; the client secret stays here, so nobody can try more cards with it from a browser.
 *  Docs: https://docs.stripe.com/payments/finalize-payments-on-the-server?type=setup */
export async function saveCard(client: StripeClientLike, customerId: string, cardToken: string, idempotencyKey: string): Promise<CardSaveResult> {
  try {
    return mapSetup(await callStripe("setupIntents.create", () => client.setupIntents.create({
      customer: customerId, confirmation_token: cardToken, confirm: true,
      allowed_payment_method_types: ["card"], // only cards can be copied to a restaurant's account
      usage: "on_session", // the person is in the chat and taps Pay each time
      expand: ["payment_method"],
    }, { idempotencyKey })));
  } catch (error) {
    if (!(error instanceof PaymentsProviderError) || error.kind !== "DECLINED") throw error;
    return { kind: "REFUSED", reason: BANK_CHECK_CODES.has(error.providerCode ?? "") ? "BANK_CHECK" : "DECLINED" };
  }
}

function mapSetup(setup: StripeSetupIntentLike): CardSaveResult {
  if (setup.status === "requires_action") return { kind: "REFUSED", reason: "BANK_CHECK" };
  if (setup.status === "requires_payment_method") return { kind: "REFUSED", reason: "DECLINED" };
  if (setup.status !== "succeeded") throw new PaymentsProviderError("UNKNOWN_OUTCOME", `SetupIntent is ${setup.status}`);
  const customerId = typeof setup.customer === "string" ? setup.customer : setup.customer?.id ?? null;
  const pm = typeof setup.payment_method === "object" ? setup.payment_method : null;
  const card = pm?.card;
  if (!pm || !card || customerId === null) throw new PaymentsProviderError("INVALID_STATE", "SetupIntent succeeded without a card");
  return {
    kind: "SAVED", livemode: setup.livemode, checkedAt: new Date(setup.created * 1000),
    card: { methodId: pm.id, customerId, brand: card.brand, last4: card.last4, expMonth: card.exp_month, expYear: card.exp_year, fingerprint: card.fingerprint ?? null },
  };
}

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
      confirm: true, error_on_requires_action: true, capture_method: "manual", ...feeParam(req.applicationFeeCents),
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

/** https://docs.stripe.com/api/payment_methods/customer_list. A person keeps five; a hundred is far beyond what can pile up. */
export async function listCards(client: StripeClientLike, customerId: string): Promise<{ methodId: string; createdAt: Date }[]> {
  try {
    const page = await callStripe("paymentMethods.list", () => client.paymentMethods.list({ customer: customerId, type: "card", limit: 100 }, {}));
    return page.data.map((pm) => ({ methodId: pm.id, createdAt: new Date(pm.created * 1000) }));
  } catch (error) {
    if (error instanceof PaymentsProviderError && error.kind === "NOT_FOUND") return [];
    throw error;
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
