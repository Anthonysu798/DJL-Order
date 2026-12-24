// Deterministic stand-in for Stripe used locally and in CI when no Stripe keys exist (PAYMENTS_ADAPTER=mock;
// decision "Mock now, keys later"). Implements the whole PaymentsAdapter port with Stripe's state machines and error
// kinds, plus dev-only drivers (simulateConfirm/Expire/AccountRestricted, signEvent) that play the customer and Stripe:
// they change state and return Stripe-shaped events, signed with the Stripe header scheme, for the real webhook route.
// Time comes from the injected clock; state lives behind MockPaymentsStore (memory for tests, JSON file for dev).
// livemode is always false. Ids: cs_mock_…, pi_mock_…, acct_mock_…, re_mock_…, fee_mock_…, evt_mock_….
import { assertCheckoutRequest } from "../checkoutRequest.ts";
import type {
  AccountReadiness, ApplicationFeeRecord, ApplicationFeeRefundRequest, CancelRequest, CaptureRequest, CheckoutSessionRequest, CheckoutSessionResult,
  CheckoutSessionState, CheckoutSessionStatus, DisputeState, CreateConnectedAccountInput, EmbeddedComponentName, PaymentIntentState, PaymentsAdapter, PayoutState,
  RefundRequest, RefundResult, VerifiedPaymentEvent, VerifiedThinEvent,
} from "../types.ts";
import { createMockAccount, mockReadiness, registerMockDomain, restrictMockAccount } from "./mockAccounts.ts";
import { confirmMockSession, createMockSession, expireMockSession, findMockSession } from "./mockCheckout.ts";
import { accountThinEvent, readSnapshotEvent, readThinEvent, sessionObject, snapshotEvent, type MockStripeEvent, type MockThinEvent } from "./mockEvents.ts";
import { cancelMockIntent, captureMockIntent, findMockIntent, listMockFees, listMockRefunds, refundMockFee, refundMockIntent, toIntentState } from "./mockIntents.ts";
import type { SavedCardCharge } from "../savedCards.ts";
import { chargeMockCard, createMockCustomer, deleteMockCustomer, detachMockCard, listMockCards, saveMockCard } from "./mockSavedCards.ts";
import { signMockPayload, verifyMockSignature, type SignedPayload } from "./mockSigning.ts";
import { mockError, nextMockId, ownedBy, resolveMockAccount } from "./mockState.ts";
import { InMemoryMockPaymentsStore, type MockPaymentsStore } from "./mockStore.ts";

/** Local/test-only signing secrets. Not credentials: they only authenticate mock events. */
export const MOCK_WEBHOOK_SECRET = "whsec_mock_maple_local_only_snapshot";
export const MOCK_THIN_WEBHOOK_SECRET = "whsec_mock_maple_local_only_thin";

export interface MockPaymentsAdapterOptions {
  readonly store?: MockPaymentsStore;
  readonly clock?: () => Date;
  readonly webhookSecret?: string;
  readonly thinWebhookSecret?: string;
}

export class MockPaymentsAdapter implements PaymentsAdapter {
  readonly provider = "mock" as const;
  readonly publishableKey = null;
  readonly store: MockPaymentsStore;
  readonly #now: () => Date;
  readonly #secret: string;
  readonly #thinSecret: string;

  constructor(options: MockPaymentsAdapterOptions = {}) {
    this.store = options.store ?? new InMemoryMockPaymentsStore();
    this.#now = options.clock ?? (() => new Date());
    this.#secret = options.webhookSecret ?? MOCK_WEBHOOK_SECRET;
    this.#thinSecret = options.thinWebhookSecret ?? MOCK_THIN_WEBHOOK_SECRET;
  }

  async createConnectedAccount(input: CreateConnectedAccountInput, idempotencyKey: string): Promise<{ accountId: string }> {
    return this.store.transact((s) => createMockAccount(s, input, idempotencyKey));
  }

  async accountReadiness(accountId: string): Promise<AccountReadiness> {
    return mockReadiness(this.store.read(), accountId);
  }

  async createAccountSession(accountId: string, components: readonly EmbeddedComponentName[]): Promise<{ clientSecret: string }> {
    if (components.length === 0) throw mockError("INVALID_REQUEST", "Account session needs at least one component");
    return this.store.transact((s) => {
      resolveMockAccount(s, accountId);
      return { clientSecret: `${nextMockId(s, "accs")}_secret_mock` };
    });
  }

  async registerPaymentMethodDomain(accountId: string, domain: string, idempotencyKey: string): Promise<{ enabled: boolean }> {
    return this.store.transact((s) => registerMockDomain(s, accountId, domain, idempotencyKey));
  }

  async createCheckoutSession(req: CheckoutSessionRequest, idempotencyKey: string): Promise<CheckoutSessionResult> {
    assertCheckoutRequest(req);
    const created = this.store.transact((s) => createMockSession(s, req, idempotencyKey, this.#now()));
    return { id: created.id, clientSecret: created.clientSecret, expiresAt: new Date(created.expiresAt * 1000), livemode: false };
  }

  async retrieveCheckoutSession(sessionId: string, accountId: string): Promise<CheckoutSessionState> {
    const session = this.store.transact((s) => findMockSession(s, sessionId, accountId, this.#now()));
    return { id: session.id, accountId, status: session.status, paymentIntentId: session.paymentIntentId, metadata: { ...session.metadata } };
  }

  async expireCheckoutSession(sessionId: string, accountId: string): Promise<{ status: CheckoutSessionStatus }> {
    const { status } = this.store.transact((s) => expireMockSession(s, sessionId, accountId, this.#now()));
    return { status };
  }

  async retrievePaymentIntent(paymentIntentId: string, accountId: string): Promise<PaymentIntentState> {
    return toIntentState(findMockIntent(this.store.read(), paymentIntentId, accountId));
  }

  async capture(req: CaptureRequest, idempotencyKey: string): Promise<PaymentIntentState> {
    return this.store.transact((s) => captureMockIntent(s, req, idempotencyKey, this.#now()));
  }

  async cancelAuthorization(req: CancelRequest, idempotencyKey: string): Promise<PaymentIntentState> {
    return this.store.transact((s) => cancelMockIntent(s, req, idempotencyKey));
  }

  async refund(req: RefundRequest, idempotencyKey: string): Promise<RefundResult> {
    return this.store.transact((s) => refundMockIntent(s, req, idempotencyKey));
  }

  async retrievePayout(payoutId: string, accountId: string): Promise<PayoutState> {
    const p = ownedBy(this.store.read().payouts?.[payoutId], accountId, "payout");
    return { id: p.id, amountCents: p.amountCents, currency: p.currency, status: p.status, arrivalOn: p.arrivalOn, failureCode: p.failureCode, livemode: p.livemode, createdAt: new Date(p.createdAt) };
  }

  async retrieveDispute(disputeId: string, accountId: string): Promise<DisputeState> {
    const d = this.store.read().disputes?.[disputeId];
    if (!d || d.accountId !== accountId) throw mockError("NOT_FOUND", "No such dispute", "resource_missing");
    return { id: d.id, paymentIntentId: d.paymentIntentId, amountCents: d.amount, reason: "fraudulent", status: d.status, evidenceDueBy: d.evidenceDueBy ? new Date(d.evidenceDueBy) : null };
  }

  async listRefunds(paymentIntentId: string, accountId: string): Promise<readonly RefundResult[]> {
    return listMockRefunds(this.store.read(), paymentIntentId, accountId);
  }

  async refundApplicationFee(req: ApplicationFeeRefundRequest, idempotencyKey: string): Promise<{ id: string }> {
    return this.store.transact((s) => refundMockFee(s, req, idempotencyKey));
  }

  async listApplicationFees(range: { readonly from: Date; readonly to: Date }): Promise<readonly ApplicationFeeRecord[]> {
    return listMockFees(this.store.read(), range);
  }

  async createCardCustomer(userId: string, key: string) { return this.store.transact((s) => createMockCustomer(s, userId, key)); }
  async saveCard(customerId: string, cardToken: string, key: string) { return this.store.transact((s) => saveMockCard(s, customerId, cardToken, key, this.#now())); }
  async chargeSavedCard(req: SavedCardCharge, key: string) { return this.store.transact((s) => chargeMockCard(s, req, key)); }
  async listCards(customerId: string) { return listMockCards(this.store.read(), customerId); }
  async detachCard(methodId: string) { this.store.transact((s) => { detachMockCard(s, methodId); }); }
  async deleteCardCustomer(customerId: string) { this.store.transact((s) => { deleteMockCustomer(s, customerId); }); }

  verifyWebhook(rawBody: string, signatureHeader: string): VerifiedPaymentEvent {
    verifyMockSignature(this.#secret, rawBody, signatureHeader, this.#now());
    return readSnapshotEvent(rawBody);
  }

  verifyThinEvent(rawBody: string, signatureHeader: string): VerifiedThinEvent {
    verifyMockSignature(this.#thinSecret, rawBody, signatureHeader, this.#now());
    return readThinEvent(rawBody);
  }

  // ---- Dev-only drivers (not on the port) ----

  /** The customer pays: "authorize" → PI requires_capture + session complete; "decline" → PI keeps requires_payment_method. */
  simulateConfirm(clientSecret: string, outcome: "authorize" | "decline"): MockStripeEvent[] {
    return this.store.transact((s) => confirmMockSession(s, clientSecret, outcome, this.#now()));
  }

  /** Stripe expires the session (as at expires_at). Returns checkout.session.expired, or null if it was not open. */
  simulateExpire(sessionId: string): MockStripeEvent | null {
    return this.store.transact((s) => {
      const session = s.sessions[sessionId];
      if (!session) throw mockError("NOT_FOUND", "No such checkout session", "resource_missing");
      const { event } = expireMockSession(s, sessionId, session.accountId, this.#now());
      return event;
    });
  }

  /** The account loses card_payments (04 §12 scenario 14). Works for created and dev-seeded accounts. */
  simulateAccountRestricted(accountId: string): MockThinEvent {
    return this.store.transact((s) => {
      restrictMockAccount(s, accountId);
      return accountThinEvent(s, accountId, this.#now());
    });
  }

  /** Re-emits the current state of a session as an event (e.g. to replay a lost webhook in a test). */
  sessionEvent(sessionId: string, type: string): MockStripeEvent {
    return this.store.transact((s) => {
      const session = s.sessions[sessionId];
      if (!session) throw mockError("NOT_FOUND", "No such checkout session", "resource_missing");
      return snapshotEvent(s, type, session.accountId, sessionObject(session), this.#now());
    });
  }

  /** The cardholder disputes a captured charge (04 §12 scenario 10). Returns charge.dispute.created. */
  simulateDispute(paymentIntentId: string, accountId: string, evidenceDueBy: Date | null = null): MockStripeEvent {
    return this.store.transact((s) => {
      const pi = findMockIntent(s, paymentIntentId, accountId);
      const id = nextMockId(s, "dp");
      const dispute = { id, accountId, paymentIntentId, amount: toIntentState(pi).amountReceivedCents, status: "needs_response", evidenceDueBy: evidenceDueBy?.toISOString() ?? null };
      s.disputes = { ...(s.disputes ?? {}), [id]: dispute };
      return snapshotEvent(s, "charge.dispute.created", accountId, { id, object: "dispute", payment_intent: paymentIntentId }, this.#now());
    });
  }

  /** The bank rules on a dispute. Returns charge.dispute.closed. */
  simulateDisputeDecision(disputeId: string, status: "won" | "lost" | "warning_closed"): MockStripeEvent {
    return this.store.transact((s) => {
      const d = s.disputes?.[disputeId];
      if (!d) throw mockError("NOT_FOUND", "No such dispute", "resource_missing");
      s.disputes = { ...s.disputes, [disputeId]: { ...d, status } };
      return snapshotEvent(s, "charge.dispute.closed", d.accountId, { id: d.id, object: "dispute", payment_intent: d.paymentIntentId }, this.#now());
    });
  }

  /** Stripe pays the restaurant out, or moves a payout on. Returns the event it would send. */
  simulatePayout(accountId: string, p: Partial<Omit<PayoutState, "createdAt">> & Pick<PayoutState, "status">): MockStripeEvent {
    return this.store.transact((s) => {
      const id = p.id ?? nextMockId(s, "po");
      const before = s.payouts?.[id];
      const now = this.#now();
      const next = { id, accountId, amountCents: 10_000, currency: "cad", arrivalOn: new Date(now.getTime() + 2 * 86_400_000).toISOString().slice(0, 10), failureCode: null, livemode: false, createdAt: now.toISOString(), ...before, ...p };
      s.payouts = { ...(s.payouts ?? {}), [id]: next };
      const type = before === undefined && p.status === "pending" ? "payout.created" : p.status === "pending" || p.status === "in_transit" ? "payout.updated" : `payout.${p.status}`;
      return snapshotEvent(s, type, accountId, { id, object: "payout" }, now);
    });
  }

  signEvent(event: MockStripeEvent): SignedPayload {
    return signMockPayload(this.#secret, JSON.stringify(event), this.#now());
  }

  signThinEvent(event: MockThinEvent): SignedPayload {
    return signMockPayload(this.#thinSecret, JSON.stringify(event), this.#now());
  }

  /** Dev test-card panel: plays the customer, then returns the events Stripe would send, signed for the webhook route. */
  confirmTestCard(clientSecret: string, outcome: "authorize" | "decline"): SignedPayload[] {
    return this.simulateConfirm(clientSecret, outcome).map((e) => this.signEvent(e));
  }
}
