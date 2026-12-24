// PaymentsAdapter port (specs/00 §6, 04). Core codes against these types only; providers live beside this file.
// Money crosses this seam as integer cents (number, safe-integer checked by the caller). Never log request bodies:
// they carry customer email. Never put secrets in errors.
import type { StripePaymentIntentStatus } from "@maple/domain";
import type { SavedCardsPort } from "./savedCards.ts";

export type PaymentProvider = "stripe" | "mock";

export type CardPaymentsStatus = "active" | "pending" | "inactive" | "none";

export interface AccountReadiness {
  readonly cardPayments: CardPaymentsStatus;
  /** Stripe requirement ids still due (e.g. "representative.verification.document"); safe to show the owner. */
  readonly requirementsDue: readonly string[];
}

export interface CreateConnectedAccountInput {
  /** Our merchant id; stored in account metadata so a v2 event can be traced back. */
  readonly merchantId: string;
  readonly displayName: string;
  /** Owner's contact email, sent to Stripe (they need it for onboarding). */
  readonly contactEmail: string;
}

export type EmbeddedComponentName = "account_onboarding" | "notification_banner" | "account_management" | "payments" | "payouts" | "disputes_list";

export interface ChargeLineInput {
  readonly name: string;
  readonly unitAmountCents: number;
  readonly quantity: number;
}

export interface CheckoutSessionRequest {
  readonly accountId: string;
  readonly checkoutId: string;
  readonly quoteId: string;
  readonly storeId: string;
  /** Must sum to totalCents; built by domain `chargeLines`. */
  readonly lines: readonly ChargeLineInput[];
  readonly totalCents: number;
  readonly applicationFeeCents: number;
  /** ≤ 22 chars including the platform prefix; null = account default. */
  readonly statementDescriptorSuffix: string | null;
  readonly customerEmail: string | null;
  /** Where redirect-based methods return to; our checkout page. */
  readonly returnUrl: string;
  /** Stripe minimum is 30 min ahead; we expire earlier ourselves when the quote expires. */
  readonly expiresAt: Date;
  /** "local" | "ci" | "staging" | "production"; goes into metadata. */
  readonly env: string;
}

export interface CheckoutSessionResult {
  readonly id: string;
  readonly clientSecret: string;
  readonly expiresAt: Date;
  readonly livemode: boolean;
}

export type CheckoutSessionStatus = "open" | "complete" | "expired";

export interface CheckoutSessionState {
  readonly id: string;
  readonly accountId: string;
  readonly status: CheckoutSessionStatus;
  readonly paymentIntentId: string | null;
  readonly metadata: Readonly<Record<string, string>>;
}

/** What a customer recognizes their card by. Display only; never logged (10 §6.1). */
export interface CardUsed { readonly brand: string; readonly last4: string }

export interface PaymentIntentState {
  readonly id: string;
  readonly accountId: string;
  readonly status: StripePaymentIntentStatus;
  readonly amountCents: number;
  readonly amountCapturableCents: number;
  readonly amountReceivedCents: number;
  /** Lower-case ISO code as Stripe reports it ("cad"). */
  readonly currency: string;
  readonly metadata: Readonly<Record<string, string>>;
  readonly latestChargeId: string | null;
  /** When the card hold runs out, as the provider says it; null when unknown or already captured. */
  readonly captureBefore: Date | null;
  /** Null when nothing was charged or held yet, or the customer paid with something other than a card. */
  readonly card: CardUsed | null;
  readonly applicationFeeId: string | null;
  /** The same for one card number on every restaurant's account; hashed at once and never logged. Absent for a wallet, whose
   *  number may be the phone's own, and for anything that isn't a card. */
  readonly cardFingerprint?: string;
  /** Decline code or last error code for the page; never the raw message. */
  readonly lastErrorCode: string | null;
}

export interface CaptureRequest {
  readonly paymentIntentId: string;
  readonly accountId: string;
  /** Omit for a full capture; partial capture releases the rest (one capture per PI). */
  readonly amountCents?: number;
  /** Platform fee to keep on a partial capture, recomputed by domain pricing. */
  readonly applicationFeeCents?: number;
}

export interface CancelRequest {
  readonly paymentIntentId: string;
  readonly accountId: string;
  readonly reason: "abandoned" | "fraudulent" | "requested_by_customer" | "duplicate";
}

export interface RefundRequest {
  readonly paymentIntentId: string;
  readonly accountId: string;
  readonly amountCents: number;
  /** Our refunds.id; stored in metadata so an unknown outcome can be found by listing (never blind-retry). */
  readonly refundId: string;
  readonly reason: "requested_by_customer" | "duplicate" | "fraudulent" | null;
}

export type ProviderRefundStatus = "pending" | "requires_action" | "succeeded" | "failed" | "canceled";

export interface RefundResult {
  readonly providerRefundId: string;
  readonly status: ProviderRefundStatus;
  readonly amountCents: number;
  /** Our refund id from metadata, when present. */
  readonly refundId: string | null;
}

export interface ApplicationFeeRefundRequest {
  readonly applicationFeeId: string;
  readonly amountCents: number;
  readonly refundId: string;
}

/** A dispute as the provider reports it (04 §8). Re-read on every charge.dispute.* event. */
export interface DisputeState {
  readonly id: string;
  readonly paymentIntentId: string | null;
  readonly amountCents: number;
  readonly reason: string | null;
  /** Provider status, e.g. "needs_response", "under_review", "won", "lost". */
  readonly status: string;
  readonly evidenceDueBy: Date | null;
}

/** pending → in_transit → paid, or failed / canceled. A payout can still go from paid to failed days later. */
export type PayoutStatus = "pending" | "in_transit" | "paid" | "failed" | "canceled";

/** A payout as the provider reports it (04 §11). Without the bank account: that never leaves the provider. */
export interface PayoutState {
  readonly id: string;
  /** Negative: the provider took money back from the restaurant's bank account. */
  readonly amountCents: number;
  readonly currency: string;
  readonly status: PayoutStatus;
  /** Calendar day (YYYY-MM-DD) it should be in the bank. */
  readonly arrivalOn: string | null;
  /** A code such as "account_closed"; never the message, which may name the bank. */
  readonly failureCode: string | null;
  readonly livemode: boolean;
  readonly createdAt: Date;
}

/** A verified snapshot event (Connect scope). The processor re-retrieves `objectId` before acting (04 §5 step 4). */
export interface VerifiedPaymentEvent {
  readonly id: string;
  readonly type: string;
  /** Connected account the event came from; null for platform events. */
  readonly account: string | null;
  readonly objectId: string;
  readonly objectType: string;
  readonly livemode: boolean;
  readonly createdAt: Date;
}

/** A verified thin (v2) event notification, e.g. capability_status_updated for an account. */
export interface VerifiedThinEvent {
  readonly id: string;
  readonly type: string;
  /** The v2 account id the event is about. */
  readonly relatedObjectId: string | null;
  readonly livemode: boolean;
  readonly createdAt: Date;
}

export interface ApplicationFeeRecord {
  readonly feeId: string;
  readonly accountId: string;
  /** The PaymentIntent of the charge that carried the fee; null when Stripe gave no charge to resolve it from. */
  readonly paymentIntentId: string | null;
  readonly amountCents: number;
  readonly refundedCents: number;
  readonly createdAt: Date;
  readonly livemode: boolean;
}

export interface PaymentsAdapter extends SavedCardsPort {
  readonly provider: PaymentProvider;
  /** Publishable key for Stripe.js / Connect.js; null for the mock. */
  readonly publishableKey: string | null;

  createConnectedAccount(input: CreateConnectedAccountInput, idempotencyKey: string): Promise<{ accountId: string }>;
  accountReadiness(accountId: string): Promise<AccountReadiness>;
  createAccountSession(accountId: string, components: readonly EmbeddedComponentName[]): Promise<{ clientSecret: string }>;
  registerPaymentMethodDomain(accountId: string, domain: string, idempotencyKey: string): Promise<{ enabled: boolean }>;

  createCheckoutSession(req: CheckoutSessionRequest, idempotencyKey: string): Promise<CheckoutSessionResult>;
  retrieveCheckoutSession(sessionId: string, accountId: string): Promise<CheckoutSessionState>;
  /** Expires an open session. Returns "complete" instead of throwing when the customer already paid (04 §4). */
  expireCheckoutSession(sessionId: string, accountId: string): Promise<{ status: CheckoutSessionStatus }>;

  retrievePaymentIntent(paymentIntentId: string, accountId: string): Promise<PaymentIntentState>;
  capture(req: CaptureRequest, idempotencyKey: string): Promise<PaymentIntentState>;
  cancelAuthorization(req: CancelRequest, idempotencyKey: string): Promise<PaymentIntentState>;
  refund(req: RefundRequest, idempotencyKey: string): Promise<RefundResult>;
  /** Lists refunds on a PI so an UNKNOWN refund can be matched by metadata.refund_id. */
  listRefunds(paymentIntentId: string, accountId: string): Promise<readonly RefundResult[]>;
  refundApplicationFee(req: ApplicationFeeRefundRequest, idempotencyKey: string): Promise<{ id: string }>;
  /** Platform application fees created in [from, to) across all connected accounts (04 §11 finance.daily). Read-only. */
  listApplicationFees(range: { readonly from: Date; readonly to: Date }): Promise<readonly ApplicationFeeRecord[]>;
  retrievePayout(payoutId: string, accountId: string): Promise<PayoutState>;
  retrieveDispute(disputeId: string, accountId: string): Promise<DisputeState>;

  /** Verifies a snapshot webhook (raw body, signature header, 5 min tolerance). Throws PaymentsProviderError("SIGNATURE"). */
  verifyWebhook(rawBody: string, signatureHeader: string): VerifiedPaymentEvent;
  /** Verifies a thin v2 event notification with its own secret. */
  verifyThinEvent(rawBody: string, signatureHeader: string): VerifiedThinEvent;
}

export type PaymentsErrorKind =
  /** Timeout, connection reset or 5xx after the request may have reached the provider: mark UNKNOWN and reconcile. */
  | "UNKNOWN_OUTCOME"
  /** Card declined / authentication failed. */
  | "DECLINED"
  /** Our request was wrong (4xx other than below); a bug, not retryable. */
  | "INVALID_REQUEST"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  /** Key missing, revoked or lacking a permission. */
  | "AUTH"
  /** The object is in a state that refuses this call (e.g. capture on a canceled PI). */
  | "INVALID_STATE"
  | "SIGNATURE";

export class PaymentsProviderError extends Error {
  readonly kind: PaymentsErrorKind;
  /** Provider error code (e.g. "card_declined", "payment_intent_unexpected_state"); never a message with PII. */
  readonly providerCode: string | null;
  constructor(kind: PaymentsErrorKind, message: string, providerCode: string | null = null) {
    super(message);
    this.name = "PaymentsProviderError";
    this.kind = kind;
    this.providerCode = providerCode;
  }
}
