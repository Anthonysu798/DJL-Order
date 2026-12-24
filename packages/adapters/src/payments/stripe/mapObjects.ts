// Stripe objects → port states. Only ids, amounts, statuses, metadata and error *codes* cross; never customer details.
// PaymentIntent object: https://docs.stripe.com/api/payment_intents/object.md
// Application fees on direct charges live on the Charge (`latest_charge.application_fee`) and are created
// asynchronously, so `applicationFeeId` can be null right after capture:
//   https://docs.stripe.com/connect/direct-charges.md?platform=web&ui=elements#collect-fees
import type { StripePaymentIntentStatus } from "@maple/domain";
import {
  PaymentsProviderError, type CardUsed, type CheckoutSessionState, type CheckoutSessionStatus, type PaymentIntentState, type ProviderRefundStatus, type RefundResult,
} from "../types.ts";
import type { StripeChargeLike, StripePaymentIntentLike, StripeRefundLike, StripeSessionLike } from "./stripeClient.ts";

const PI_STATUSES: ReadonlySet<string> = new Set<StripePaymentIntentStatus>([
  "requires_payment_method", "requires_confirmation", "requires_action", "processing", "requires_capture", "succeeded", "canceled",
]);

function isPiStatus(status: string): status is StripePaymentIntentStatus {
  return PI_STATUSES.has(status);
}

function idOf(value: string | { readonly id: string } | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : value.id;
}

// "a fingerprint that's universal across all connected accounts", for cards a platform creates on them; "for payment methods
// that tokenize card information (Apple Pay, Google Pay), the tokenized number might be provided instead" (read 2026-12-24):
// https://docs.stripe.com/changelog/2018-01-23/connect-platforms-identify-reused-cards-bank-accounts
// https://docs.stripe.com/api/payment_methods/object.md?query=card
function fingerprintOf(charge: StripeChargeLike | null): { cardFingerprint?: string } {
  const card = charge?.payment_method_details?.card;
  return card?.fingerprint && !card.wallet ? { cardFingerprint: card.fingerprint } : {};
}

// https://docs.stripe.com/api/charges/object (payment_method_details.card.brand, .last4)
function cardUsed(charge: StripeChargeLike | null): CardUsed | null {
  const card = charge?.payment_method_details?.card;
  return card?.brand && card.last4 && /^\d{4}$/.test(card.last4) ? { brand: card.brand.slice(0, 30), last4: card.last4 } : null;
}

export function mapPaymentIntent(pi: StripePaymentIntentLike, accountId: string): PaymentIntentState {
  // A status this build does not know cannot be acted on safely: reconcile later instead of guessing.
  if (!isPiStatus(pi.status)) throw new PaymentsProviderError("UNKNOWN_OUTCOME", `Unrecognised PaymentIntent status "${pi.status.slice(0, 40)}"`);
  const charge = typeof pi.latest_charge === "object" ? pi.latest_charge : null;
  const error = pi.last_payment_error;
  const captureBefore = charge?.payment_method_details?.card?.capture_before;
  return {
    id: pi.id,
    accountId,
    status: pi.status,
    amountCents: pi.amount,
    amountCapturableCents: pi.amount_capturable,
    amountReceivedCents: pi.amount_received,
    currency: pi.currency,
    metadata: { ...pi.metadata },
    latestChargeId: idOf(pi.latest_charge),
    captureBefore: captureBefore ? new Date(captureBefore * 1000) : null,
    card: cardUsed(charge), ...fingerprintOf(charge),
    applicationFeeId: idOf(charge?.application_fee),
    lastErrorCode: error ? (error.decline_code ?? error.code ?? null) : null,
  };
}

function sessionStatus(status: string | null): CheckoutSessionStatus {
  if (status === "open" || status === "complete" || status === "expired") return status;
  throw new PaymentsProviderError("UNKNOWN_OUTCOME", "Checkout Session has no recognised status");
}

export function mapSession(session: StripeSessionLike, accountId: string): CheckoutSessionState {
  return {
    id: session.id,
    accountId,
    status: sessionStatus(session.status),
    paymentIntentId: idOf(session.payment_intent),
    metadata: { ...(session.metadata ?? {}) },
  };
}

const REFUND_STATUSES: ReadonlySet<string> = new Set<ProviderRefundStatus>(["pending", "requires_action", "succeeded", "failed", "canceled"]);

function refundStatus(status: string | null): ProviderRefundStatus {
  if (status !== null && REFUND_STATUSES.has(status)) return status as ProviderRefundStatus;
  return "pending"; // null or new status: treat as not final; the refund webhook / reconcile settles it
}

export function mapRefund(refund: StripeRefundLike): RefundResult {
  return {
    providerRefundId: refund.id,
    status: refundStatus(refund.status),
    amountCents: refund.amount,
    refundId: refund.metadata?.["refund_id"] ?? null,
  };
}
