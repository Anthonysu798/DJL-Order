// Checkout Session state machine of the mock: open → complete (customer authorized) | expired (expire call, or
// expires_at passed). Like Checkout with manual capture, the PaymentIntent appears on first confirmation; an
// authorized PI waits in requires_capture; a decline leaves it in requires_payment_method with an error code.
// https://docs.stripe.com/api/checkout/sessions/object.md · https://docs.stripe.com/payments/place-a-hold-on-a-payment-method.md
import { randomBytes } from "node:crypto";
import type { CheckoutSessionRequest, CheckoutSessionStatus } from "../types.ts";
import { intentObject, sessionObject, snapshotEvent, type MockStripeEvent } from "./mockEvents.ts";
import { withIdempotency } from "./mockIdempotency.ts";
import { mockError, nextMockId, ownedBy, resolveMockAccount, type MockIntent, type MockPaymentsState, type MockSession } from "./mockState.ts";

/** JSON-safe result kept for idempotent replay (the file store cannot hold Date objects). */
export interface MockCreatedSession {
  readonly id: string;
  readonly clientSecret: string;
  readonly expiresAt: number;
}

const MIN_EXPIRY_S = 29 * 60; // Stripe: 30 min; one minute of slack for the time between building and sending the request
const MAX_EXPIRY_S = 24 * 60 * 60;
const unix = (d: Date): number => Math.floor(d.getTime() / 1000);

export function createMockSession(state: MockPaymentsState, req: CheckoutSessionRequest, idempotencyKey: string, now: Date): MockCreatedSession {
  const account = resolveMockAccount(state, req.accountId);
  return withIdempotency(state, `${req.accountId}|checkout.sessions.create`, idempotencyKey, req, () => {
    if (account.cardPayments !== "active") throw mockError("INVALID_REQUEST", "Account cannot accept card payments", "account_invalid");
    const expiresAt = unix(req.expiresAt);
    const ahead = expiresAt - unix(now);
    if (ahead < MIN_EXPIRY_S || ahead > MAX_EXPIRY_S) throw mockError("INVALID_REQUEST", "expires_at must be 30 minutes to 24 hours ahead", "parameter_invalid_integer");
    const id = nextMockId(state, "cs");
    const session: MockSession = {
      id, accountId: req.accountId, status: "open", clientSecret: `${id}_secret_${randomBytes(12).toString("hex")}`, paymentIntentId: null,
      metadata: { checkout_id: req.checkoutId, quote_id: req.quoteId },
      paymentIntentMetadata: { checkout_id: req.checkoutId, quote_id: req.quoteId, store_id: req.storeId, env: req.env },
      amountTotal: req.totalCents, applicationFeeCents: req.applicationFeeCents, expiresAt,
    };
    state.sessions[id] = session;
    return { id, clientSecret: session.clientSecret, expiresAt };
  });
}

function cancelOpenIntent(state: MockPaymentsState, session: MockSession): void {
  const pi = session.paymentIntentId ? state.intents[session.paymentIntentId] : undefined;
  if (pi && pi.status === "requires_payment_method") state.intents[pi.id] = { ...pi, status: "canceled" };
}

function markExpired(state: MockPaymentsState, session: MockSession): MockSession {
  const expired: MockSession = { ...session, status: "expired" };
  state.sessions[session.id] = expired;
  cancelOpenIntent(state, session);
  return expired;
}

/** Stripe expires sessions on its own at expires_at; the mock does it lazily whenever a session is touched. */
export function settleSession(state: MockPaymentsState, session: MockSession, now: Date): MockSession {
  return session.status === "open" && unix(now) >= session.expiresAt ? markExpired(state, session) : session;
}

export function findMockSession(state: MockPaymentsState, sessionId: string, accountId: string, now: Date): MockSession {
  resolveMockAccount(state, accountId);
  return settleSession(state, ownedBy(state.sessions[sessionId], accountId, "checkout session"), now);
}

export function expireMockSession(
  state: MockPaymentsState, sessionId: string, accountId: string, now: Date,
): { status: CheckoutSessionStatus; event: MockStripeEvent | null } {
  const session = findMockSession(state, sessionId, accountId, now);
  if (session.status !== "open") return { status: session.status, event: null };
  const expired = markExpired(state, session);
  return { status: "expired", event: snapshotEvent(state, "checkout.session.expired", accountId, sessionObject(expired), now) };
}

function intentFor(state: MockPaymentsState, session: MockSession): MockIntent {
  const existing = session.paymentIntentId ? state.intents[session.paymentIntentId] : undefined;
  if (existing) return existing;
  return {
    id: nextMockId(state, "pi"), accountId: session.accountId, sessionId: session.id, status: "requires_payment_method",
    amount: session.amountTotal, amountCapturable: 0, amountReceived: 0, currency: "cad", metadata: { ...session.paymentIntentMetadata },
    applicationFeeAmount: session.applicationFeeCents, latestChargeId: null, applicationFeeId: null, lastErrorCode: null,
  };
}

/** Simulates the customer paying on our checkout page with an approving or declining card. */
export function confirmMockSession(
  state: MockPaymentsState, clientSecret: string, outcome: "authorize" | "decline", now: Date,
): MockStripeEvent[] {
  const found = Object.values(state.sessions).find((s) => s.clientSecret === clientSecret);
  if (!found) throw mockError("NOT_FOUND", "No such checkout session", "resource_missing");
  const session = settleSession(state, found, now);
  if (session.status !== "open") throw mockError("INVALID_STATE", `Checkout session is ${session.status}`, "checkout_session_unexpected_state");
  const base = intentFor(state, session);
  if (outcome === "decline") {
    const declined: MockIntent = { ...base, status: "requires_payment_method", lastErrorCode: "card_declined" };
    state.intents[declined.id] = declined;
    state.sessions[session.id] = { ...session, paymentIntentId: declined.id };
    return [snapshotEvent(state, "payment_intent.payment_failed", session.accountId, intentObject(declined), now)];
  }
  const authorized: MockIntent = {
    ...base, status: "requires_capture", amountCapturable: base.amount, latestChargeId: nextMockId(state, "ch"), lastErrorCode: null,
  };
  state.intents[authorized.id] = authorized;
  const complete: MockSession = { ...session, status: "complete", paymentIntentId: authorized.id };
  state.sessions[session.id] = complete;
  return [
    snapshotEvent(state, "checkout.session.completed", session.accountId, sessionObject(complete), now),
    snapshotEvent(state, "payment_intent.amount_capturable_updated", session.accountId, intentObject(authorized), now),
  ];
}
