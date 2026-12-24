// PaymentIntent, refund and application-fee rules of the mock, mirroring Stripe: one capture per PI (a partial capture
// releases the rest), capture/cancel/refund on the wrong state → INVALID_STATE, never refund more than captured,
// application fee capped at the captured amount and refundable in parts up to its amount.
// https://docs.stripe.com/api/payment_intents/capture.md · https://docs.stripe.com/api/fee_refunds/create.md
// Difference from Stripe: the application fee object is created synchronously on capture (Stripe: asynchronously).
import type {
  ApplicationFeeRecord,
  ApplicationFeeRefundRequest, CancelRequest, CaptureRequest, PaymentIntentState, ProviderRefundStatus, RefundRequest, RefundResult,
} from "../types.ts";
import { withIdempotency } from "./mockIdempotency.ts";
import { mockError, nextMockId, ownedBy, resolveMockAccount, type MockIntent, type MockPaymentsState, type MockRefund } from "./mockState.ts";

export function toIntentState(pi: MockIntent): PaymentIntentState {
  return {
    id: pi.id, accountId: pi.accountId, status: pi.status, amountCents: pi.amount, amountCapturableCents: pi.amountCapturable,
    amountReceivedCents: pi.amountReceived, currency: pi.currency, metadata: { ...pi.metadata }, latestChargeId: pi.latestChargeId, captureBefore: null,
    card: pi.latestChargeId ? { brand: "visa", last4: pi.cardLast4 ?? "4242" } : null,
    applicationFeeId: pi.applicationFeeId, lastErrorCode: pi.lastErrorCode, ...(pi.cardFingerprint ? { cardFingerprint: pi.cardFingerprint } : {}),
  };
}

export function toRefundResult(refund: MockRefund): RefundResult {
  return { providerRefundId: refund.id, status: refund.status, amountCents: refund.amount, refundId: refund.refundId };
}

export function findMockIntent(state: MockPaymentsState, paymentIntentId: string, accountId: string): MockIntent {
  resolveMockAccount(state, accountId);
  return ownedBy(state.intents[paymentIntentId], accountId, "payment_intent");
}

function isPositiveCents(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

const unexpectedState = (pi: MockIntent, action: string) =>
  mockError("INVALID_STATE", `Cannot ${action} a PaymentIntent with status ${pi.status}`, "payment_intent_unexpected_state");

export function captureMockIntent(state: MockPaymentsState, req: CaptureRequest, idempotencyKey: string, now: Date = new Date()): PaymentIntentState {
  const pi = findMockIntent(state, req.paymentIntentId, req.accountId);
  return withIdempotency(state, `${req.accountId}|payment_intents.capture`, idempotencyKey, req, () => {
    if (pi.status !== "requires_capture") throw unexpectedState(pi, "capture");
    const amount = req.amountCents ?? pi.amountCapturable;
    if (!isPositiveCents(amount) || amount > pi.amountCapturable) throw mockError("INVALID_REQUEST", "amount_to_capture exceeds the capturable amount", "amount_too_large");
    const requestedFee = req.applicationFeeCents ?? pi.applicationFeeAmount;
    if (!Number.isSafeInteger(requestedFee) || requestedFee < 0) throw mockError("INVALID_REQUEST", "application_fee_amount must be non-negative integer cents");
    const fee = Math.min(requestedFee, amount);
    let applicationFeeId: string | null = null;
    if (fee > 0) {
      applicationFeeId = nextMockId(state, "fee");
      state.fees[applicationFeeId] = {
        id: applicationFeeId, accountId: pi.accountId, amount: fee, refunded: 0, paymentIntentId: pi.id, createdAt: Math.floor(now.getTime() / 1000),
      };
    }
    const captured: MockIntent = {
      ...pi, status: "succeeded", amountCapturable: 0, amountReceived: amount, applicationFeeAmount: fee, applicationFeeId,
    };
    state.intents[pi.id] = captured;
    return toIntentState(captured);
  });
}

const CANCELABLE: ReadonlySet<MockIntent["status"]> = new Set(["requires_payment_method", "requires_capture", "requires_confirmation", "requires_action"]);

export function cancelMockIntent(state: MockPaymentsState, req: CancelRequest, idempotencyKey: string): PaymentIntentState {
  const pi = findMockIntent(state, req.paymentIntentId, req.accountId);
  return withIdempotency(state, `${req.accountId}|payment_intents.cancel`, idempotencyKey, req, () => {
    if (!CANCELABLE.has(pi.status)) throw unexpectedState(pi, "cancel");
    if (pi.sessionId !== null && state.sessions[pi.sessionId]?.status === "open") {
      throw mockError("INVALID_STATE", "PaymentIntent belongs to an open Checkout Session; expire the session instead", "payment_intent_unexpected_state");
    }
    const canceled: MockIntent = { ...pi, status: "canceled", amountCapturable: 0 };
    state.intents[pi.id] = canceled;
    return toIntentState(canceled);
  });
}

const COUNTS_AGAINST_CAPTURE: ReadonlySet<ProviderRefundStatus> = new Set(["pending", "requires_action", "succeeded"]);

export function refundMockIntent(state: MockPaymentsState, req: RefundRequest, idempotencyKey: string): RefundResult {
  const pi = findMockIntent(state, req.paymentIntentId, req.accountId);
  return withIdempotency(state, `${req.accountId}|refunds.create`, idempotencyKey, req, () => {
    if (pi.status !== "succeeded") throw unexpectedState(pi, "refund");
    if (!isPositiveCents(req.amountCents)) throw mockError("INVALID_REQUEST", "Refund amount must be positive integer cents");
    const refunded = Object.values(state.refunds)
      .filter((r) => r.paymentIntentId === pi.id && COUNTS_AGAINST_CAPTURE.has(r.status))
      .reduce((sum, r) => sum + r.amount, 0);
    if (req.amountCents > pi.amountReceived - refunded) throw mockError("INVALID_REQUEST", "Refund exceeds the unrefunded captured amount", "amount_too_large");
    const refund: MockRefund = {
      id: nextMockId(state, "re"), accountId: pi.accountId, paymentIntentId: pi.id, amount: req.amountCents, status: "succeeded", refundId: req.refundId,
    };
    state.refunds[refund.id] = refund;
    return toRefundResult(refund);
  });
}

export function listMockRefunds(state: MockPaymentsState, paymentIntentId: string, accountId: string): RefundResult[] {
  findMockIntent(state, paymentIntentId, accountId);
  return Object.values(state.refunds).filter((r) => r.paymentIntentId === paymentIntentId).map(toRefundResult);
}

export function refundMockFee(state: MockPaymentsState, req: ApplicationFeeRefundRequest, idempotencyKey: string): { id: string } {
  return withIdempotency(state, `platform|application_fees.refunds.create`, idempotencyKey, req, () => {
    const fee = state.fees[req.applicationFeeId];
    if (!fee) throw mockError("NOT_FOUND", "No such application fee", "resource_missing");
    if (!isPositiveCents(req.amountCents) || req.amountCents > fee.amount - fee.refunded) {
      throw mockError("INVALID_REQUEST", "Fee refund exceeds the unrefunded fee", "amount_too_large");
    }
    state.fees[fee.id] = { ...fee, refunded: fee.refunded + req.amountCents };
    return { id: nextMockId(state, "fr") };
  });
}

/** Fees created in [from, to), like GET /v1/application_fees?created[gte]&created[lt] on the platform. */
export function listMockFees(state: MockPaymentsState, range: { readonly from: Date; readonly to: Date }): readonly ApplicationFeeRecord[] {
  const from = range.from.getTime() / 1000;
  const to = range.to.getTime() / 1000;
  return Object.values(state.fees)
    .filter((f) => f.createdAt !== undefined && f.createdAt >= from && f.createdAt < to)
    .map((f) => ({
      feeId: f.id, accountId: f.accountId, paymentIntentId: f.paymentIntentId ?? null, amountCents: f.amount, refundedCents: f.refunded,
      createdAt: new Date((f.createdAt ?? 0) * 1000), livemode: false,
    }));
}
