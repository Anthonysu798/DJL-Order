// PaymentsAdapter on Stripe Connect direct charges (specs/04 §2, §4–§7; ADR-007). One StripeClient instance per
// adapter, built from a RESTRICTED key (rk_…); every connected-account call carries `stripeAccount`, every create /
// capture / cancel / refund / expire / account call carries the caller's idempotency key (effect key from the outbox).
// Docs (fetched 2026-12-20):
//   https://docs.stripe.com/api/checkout/sessions/create.md · https://docs.stripe.com/connect/direct-charges.md?platform=web&ui=elements
//   https://docs.stripe.com/payments/place-a-hold-on-a-payment-method.md · https://docs.stripe.com/api/payment_intents/capture.md
//   https://docs.stripe.com/api/fee_refunds/create.md · https://docs.stripe.com/api/v2/core/accounts/create.md
//   https://docs.stripe.com/connect/accounts-v2.md · https://docs.stripe.com/connect/get-started-connect-embedded-components.md
// Refunds never set `refund_application_fee`: the platform's share is decided by the 04 §7.1 matrix and refunded
// explicitly with applicationFees.createRefund (04 §7.2 step 4).
import { assertCheckoutRequest } from "../checkoutRequest.ts";
import { assertRestrictedKey } from "../restrictedKey.ts";
import {
  PaymentsProviderError, type AccountReadiness, type ApplicationFeeRecord, type ApplicationFeeRefundRequest, type CancelRequest, type CaptureRequest,
  type CheckoutSessionRequest, type CheckoutSessionResult, type CheckoutSessionState, type DisputeState, type CheckoutSessionStatus,
  type CreateConnectedAccountInput, type EmbeddedComponentName, type PaymentIntentState, type PaymentsAdapter, type PayoutState, type RefundRequest,
  type RefundResult, type VerifiedPaymentEvent, type VerifiedThinEvent,
} from "../types.ts";
import { listApplicationFees } from "./applicationFees.ts";
import { ACCOUNT_INCLUDE, accountReadiness, accountSessionComponents, connectedAccountParams } from "./accounts.ts";
import { checkoutSessionParams } from "./checkoutSessionParams.ts";
import { feeParam } from "./feeParam.ts";
import { callStripe } from "./mapErrors.ts";
import type { SavedCardCharge } from "../savedCards.ts";
import * as cards from "./savedCards.ts";
import { mapPaymentIntent, mapRefund, mapSession } from "./mapObjects.ts";
import { retrievePayout } from "./payouts.ts";
import { createStripeClient, type StripeClientLike, type StripeRefundLike } from "./stripeClient.ts";
import { verifySnapshotEvent, verifyThinEventNotification } from "./webhooks.ts";

export interface StripePaymentsConfig {
  /** Restricted key (rk_test_… / rk_live_…) scoped to this service. Never a secret key. */
  readonly apiKey: string;
  readonly publishableKey: string;
  /** Signing secret of the Connect snapshot-event endpoint. Only the API has it; the worker never verifies events. */
  readonly webhookSecret?: string;
  /** Signing secret of the thin (v2) event destination. Only the API has it. */
  readonly thinWebhookSecret?: string;
  readonly timeoutMs?: number;
  /** Must stay 0: retries are ours (same idempotency key + reconciliation), never the SDK's. */
  readonly maxNetworkRetries?: 0;
  /** rk_live_ keys are refused unless this is true. */
  readonly allowLive?: boolean;
}

export const DEFAULT_STRIPE_TIMEOUT_MS = 10_000;
const PI_EXPAND = ["latest_charge"];

export class StripePaymentsAdapter implements PaymentsAdapter {
  readonly provider = "stripe" as const;
  readonly publishableKey: string;
  readonly #client: StripeClientLike;
  readonly #config: StripePaymentsConfig;

  /** `client` is injectable for tests; production builds its own single SDK instance from `config.apiKey`. */
  constructor(config: StripePaymentsConfig, client?: StripeClientLike) {
    assertRestrictedKey(config.apiKey, config.allowLive === true);
    this.#config = config;
    this.publishableKey = config.publishableKey;
    this.#client = client ?? createStripeClient({ apiKey: config.apiKey, timeoutMs: config.timeoutMs ?? DEFAULT_STRIPE_TIMEOUT_MS });
  }

  async createConnectedAccount(input: CreateConnectedAccountInput, idempotencyKey: string): Promise<{ accountId: string }> {
    const account = await callStripe("v2.core.accounts.create", () =>
      this.#client.v2.core.accounts.create(connectedAccountParams(input), { idempotencyKey }));
    return { accountId: account.id };
  }

  async accountReadiness(accountId: string): Promise<AccountReadiness> {
    const account = await callStripe("v2.core.accounts.retrieve", () =>
      this.#client.v2.core.accounts.retrieve(accountId, { include: ACCOUNT_INCLUDE }, {}));
    return accountReadiness(account);
  }

  async createAccountSession(accountId: string, components: readonly EmbeddedComponentName[]): Promise<{ clientSecret: string }> {
    if (components.length === 0) throw new PaymentsProviderError("INVALID_REQUEST", "Account session needs at least one component");
    const session = await callStripe("accountSessions.create", () =>
      this.#client.accountSessions.create({ account: accountId, components: accountSessionComponents(components) }, {}));
    return { clientSecret: session.client_secret };
  }

  async registerPaymentMethodDomain(accountId: string, domain: string, idempotencyKey: string): Promise<{ enabled: boolean }> {
    const pmd = await callStripe("paymentMethodDomains.create", () =>
      this.#client.paymentMethodDomains.create({ domain_name: domain, enabled: true }, { stripeAccount: accountId, idempotencyKey }));
    return { enabled: pmd.apple_pay.status === "active" };
  }

  async createCheckoutSession(req: CheckoutSessionRequest, idempotencyKey: string): Promise<CheckoutSessionResult> {
    assertCheckoutRequest(req);
    const session = await callStripe("checkout.sessions.create", () =>
      this.#client.checkout.sessions.create(checkoutSessionParams(req), { stripeAccount: req.accountId, idempotencyKey }));
    if (!session.client_secret) throw new PaymentsProviderError("UNKNOWN_OUTCOME", "Checkout Session returned without a client secret");
    return { id: session.id, clientSecret: session.client_secret, expiresAt: new Date(session.expires_at * 1000), livemode: session.livemode };
  }

  async retrieveCheckoutSession(sessionId: string, accountId: string): Promise<CheckoutSessionState> {
    const session = await callStripe("checkout.sessions.retrieve", () =>
      this.#client.checkout.sessions.retrieve(sessionId, {}, { stripeAccount: accountId }));
    return mapSession(session, accountId);
  }

  /** 04 §4: if the customer already paid, the webhook path wins — report "complete" instead of failing. */
  async expireCheckoutSession(sessionId: string, accountId: string): Promise<{ status: CheckoutSessionStatus }> {
    try {
      const session = await callStripe("checkout.sessions.expire", () =>
        this.#client.checkout.sessions.expire(sessionId, {}, { stripeAccount: accountId, idempotencyKey: `expire:${sessionId}` }));
      return { status: mapSession(session, accountId).status };
    } catch (err) {
      if (!(err instanceof PaymentsProviderError) || (err.kind !== "INVALID_STATE" && err.kind !== "INVALID_REQUEST")) throw err;
      const current = await this.retrieveCheckoutSession(sessionId, accountId);
      if (current.status === "open") throw err;
      return { status: current.status };
    }
  }

  async retrievePaymentIntent(paymentIntentId: string, accountId: string): Promise<PaymentIntentState> {
    const pi = await callStripe("paymentIntents.retrieve", () =>
      this.#client.paymentIntents.retrieve(paymentIntentId, { expand: PI_EXPAND }, { stripeAccount: accountId }));
    return mapPaymentIntent(pi, accountId);
  }

  async capture(req: CaptureRequest, idempotencyKey: string): Promise<PaymentIntentState> {
    const params = {
      ...(req.amountCents !== undefined ? { amount_to_capture: req.amountCents } : {}),
      ...feeParam(req.applicationFeeCents),
      expand: PI_EXPAND,
    };
    const pi = await callStripe("paymentIntents.capture", () =>
      this.#client.paymentIntents.capture(req.paymentIntentId, params, { stripeAccount: req.accountId, idempotencyKey }));
    return mapPaymentIntent(pi, req.accountId);
  }

  async cancelAuthorization(req: CancelRequest, idempotencyKey: string): Promise<PaymentIntentState> {
    const pi = await callStripe("paymentIntents.cancel", () =>
      this.#client.paymentIntents.cancel(req.paymentIntentId, { cancellation_reason: req.reason, expand: PI_EXPAND }, { stripeAccount: req.accountId, idempotencyKey }));
    return mapPaymentIntent(pi, req.accountId);
  }

  async refund(req: RefundRequest, idempotencyKey: string): Promise<RefundResult> {
    const params = {
      payment_intent: req.paymentIntentId,
      amount: req.amountCents,
      ...(req.reason !== null ? { reason: req.reason } : {}),
      metadata: { refund_id: req.refundId },
    };
    const refund = await callStripe("refunds.create", () => this.#client.refunds.create(params, { stripeAccount: req.accountId, idempotencyKey }));
    return mapRefund(refund);
  }

  retrievePayout(payoutId: string, accountId: string): Promise<PayoutState> {
    return retrievePayout(this.#client, payoutId, accountId);
  }

  async retrieveDispute(disputeId: string, accountId: string): Promise<DisputeState> {
    const d = await callStripe("disputes.retrieve", () => this.#client.disputes.retrieve(disputeId, {}, { stripeAccount: accountId }));
    const due = d.evidence_details?.due_by ?? null;
    return {
      id: d.id, paymentIntentId: typeof d.payment_intent === "string" ? d.payment_intent : d.payment_intent?.id ?? null,
      amountCents: d.amount, reason: d.reason, status: d.status, evidenceDueBy: due === null ? null : new Date(due * 1000),
    };
  }

  async listRefunds(paymentIntentId: string, accountId: string): Promise<readonly RefundResult[]> {
    const all: StripeRefundLike[] = [];
    let startingAfter: string | undefined;
    for (let page = 0; page < 20; page++) {
      const params = { payment_intent: paymentIntentId, limit: 100, ...(startingAfter ? { starting_after: startingAfter } : {}) };
      const list = await callStripe("refunds.list", () => this.#client.refunds.list(params, { stripeAccount: accountId }));
      all.push(...list.data);
      const last = list.data.at(-1);
      if (!list.has_more || last === undefined) break;
      startingAfter = last.id;
    }
    return all.map(mapRefund);
  }

  async refundApplicationFee(req: ApplicationFeeRefundRequest, idempotencyKey: string): Promise<{ id: string }> {
    // Platform-level object: no stripeAccount header.
    const feeRefund = await callStripe("applicationFees.createRefund", () =>
      this.#client.applicationFees.createRefund(req.applicationFeeId, { amount: req.amountCents, metadata: { refund_id: req.refundId } }, { idempotencyKey }));
    return { id: feeRefund.id };
  }

  async listApplicationFees(range: { readonly from: Date; readonly to: Date }): Promise<readonly ApplicationFeeRecord[]> {
    return listApplicationFees(this.#client, range);
  }

  createCardCustomer(userId: string, idempotencyKey: string) { return cards.createCardCustomer(this.#client, userId, idempotencyKey); }
  saveCard(customerId: string, cardToken: string, key: string) { return cards.saveCard(this.#client, customerId, cardToken, key); }
  chargeSavedCard(req: SavedCardCharge, key: string) { return cards.chargeSavedCard(this.#client, req, key); }
  listCards(customerId: string) { return cards.listCards(this.#client, customerId); }
  detachCard(methodId: string) { return cards.detachCard(this.#client, methodId); }
  deleteCardCustomer(customerId: string) { return cards.deleteCardCustomer(this.#client, customerId); }

  verifyWebhook(rawBody: string, signatureHeader: string): VerifiedPaymentEvent {
    return verifySnapshotEvent(this.#client, requireSecret(this.#config.webhookSecret), rawBody, signatureHeader);
  }

  verifyThinEvent(rawBody: string, signatureHeader: string): VerifiedThinEvent {
    return verifyThinEventNotification(this.#client, requireSecret(this.#config.thinWebhookSecret), rawBody, signatureHeader);
  }
}

// Fail closed: a service without the signing secret refuses every event rather than accepting unsigned ones.
function requireSecret(secret: string | undefined): string {
  if (!secret) throw new Error("Webhook signing secret is not configured for this service");
  return secret;
}
