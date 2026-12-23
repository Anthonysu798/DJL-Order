// Builds the provider session request for one checkout version (04 §4). It must be byte-for-byte reproducible from stored
// state: /pay retries and reconciliation re-send it with the same idempotency key `cs:{checkout}:{payment_attempt}` (CHK-003),
// so the provider returns the original session instead of creating a second PaymentIntent.
import type { CheckoutSessionRequest } from "@maple/adapters";
import { MINUTE_MS, chargeLines, type ChargeLineKind } from "@maple/domain";
import type { QuoteRecord } from "../quote/index.ts";

/** Stripe needs ≥ 30 min; we expire the session ourselves when the quote or checkout ends (04 §4). */
export const SESSION_LIFETIME_MS = 35 * MINUTE_MS;

// Line names show in the restaurant's Stripe dashboard, not to the customer (our own receipt is localized).
// TODO(product): localize once Stripe receipts are enabled for customers (DECISIONS-LOG 2026-12-20 · payments).
const FIXED_LABELS: Partial<Record<ChargeLineKind, string>> = { SERVICE_FEE: "Service fee", DELIVERY: "Delivery fee", TIP: "Tip" };

export function sessionIdempotencyKey(checkoutId: string, paymentAttempt: number): string {
  return `cs:${checkoutId}:${paymentAttempt}`;
}

/** Where a bank's own page sends the customer back. Set here only: Stripe.js refuses a second one in `confirm()`. */
export function checkoutReturnUrl(webOrigin: string, checkoutId: string): string {
  return `${webOrigin}/c/${checkoutId}?paid=1`;
}

export interface SessionInputs {
  readonly checkoutId: string;
  readonly accountId: string;
  readonly quote: QuoteRecord;
  readonly customerEmail: string | null;
  readonly paymentStartedAt: Date;
  readonly webOrigin: string;
  readonly env: string;
}

export function buildSessionRequest(input: SessionInputs): CheckoutSessionRequest {
  const lines = chargeLines(input.quote.body).map((l) => ({
    name: (FIXED_LABELS[l.kind] ?? l.label).slice(0, 120), unitAmountCents: l.unitAmountCents, quantity: l.quantity,
  }));
  return {
    accountId: input.accountId, checkoutId: input.checkoutId, quoteId: input.quote.id, storeId: input.quote.storeId, lines,
    totalCents: input.quote.body.total_cents, applicationFeeCents: input.quote.body.application_fee_cents,
    statementDescriptorSuffix: null, customerEmail: input.customerEmail, returnUrl: checkoutReturnUrl(input.webOrigin, input.checkoutId),
    expiresAt: new Date(input.paymentStartedAt.getTime() + SESSION_LIFETIME_MS), env: input.env,
  };
}
