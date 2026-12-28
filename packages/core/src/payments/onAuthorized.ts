// Authorization → order (04 §5 step 4–5). Triggered by checkout.session.completed and
// payment_intent.amount_capturable_updated alike; both converge here and the second is a no-op (EC-081).
// The PaymentIntent is re-retrieved: the order exists only if the PI is requires_capture for the quoted amount, in CAD,
// on the store's own account. Otherwise the authorization is canceled after commit and an exception opened (CHK-006).
// The PI must also belong to the session stored on the checkout: an authorization from any other session (an older
// attempt, a session that was never recorded) is a stray second hold and is voided too (CHK-002, security review H2).
import { recordCheckoutConsent } from "../account/index.ts";
import { uuidv7 } from "@maple/db";
import { DomainError, completeCheckout, convertCart, quoteKind, type QuoteBody } from "@maple/domain";
import type { PaymentIntentState } from "@maple/adapters";
import type { PoolClient } from "pg";
import { decryptPii } from "../pii/index.ts";
import { attachCredit, creditIsHeld } from "../credits/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { alreadyReleased, refuseHold } from "./releaseHold.ts";
import { closedNow, saleStopped } from "./storeStop.ts";
import { insertOrderSnapshot, lightUserFor } from "./orderRows.ts";
import { addOrderEvent, inSystemTx, openException, type SystemPaymentsDeps } from "./systemDeps.ts";

export interface AuthorizedDeps extends SystemPaymentsDeps {
  readonly piiKey: Uint8Array;
}

/** The reviewers' test kitchen "answers" after 20 s, so they see the waiting stage first (06 §12, specs/12 §2). */
const TEST_ACCEPT_DELAY_MS = 20_000;
/** With the worker's own pace this keeps the text within 30 s of the order (MRC-013). */
const UNWATCHED_CHECK_MS = 20_000;
const CALL_AFTER_MS = 90_000; // or halfway, where a restaurant gives itself less than three minutes

/** STOPPED: the store may not sell any more; the checkout ended and the hold is released through the outbox (EC-243). */
type Outcome = "CREATED" | "DUPLICATE" | "STOPPED" | "NOT_AUTHORIZED" | "MISMATCH" | "STRAY" | "UNKNOWN_CHECKOUT" | "WAIT";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface CheckoutJoin {
  id: string; cart_id: string; quote_id: string; status: string; stripe_account_id: string | null; stripe_checkout_session_id: string | null; livemode: boolean; user_id: string | null;
  contact_email_enc: Buffer | null; contact_email_hash: Buffer | null; contact_phone_enc: Buffer | null; contact_first_name: string | null; locale: string | null;
  contact_last_initial: string | null; channel: string; notes_for_kitchen: string | null; store_id: string; merchant_id: string;
  saved_attempt_id: string | null; accept_timeout_seconds: number; test_auto_accept: boolean; body: QuoteBody; cart_user_id: string | null; marketing_consent_at: Date | null;
  /** When the customer tapped Pay, on our page or in a chat: both write it in the step that starts the payment. */
  payment_started_at: Date | null;
}

async function loadForOrder(tx: PoolClient, checkoutId: string): Promise<CheckoutJoin | null> {
  const { rows } = await tx.query<CheckoutJoin>(
    `SELECT c.id, c.cart_id, c.quote_id, c.status, c.stripe_account_id, c.stripe_checkout_session_id, c.saved_attempt_id, c.livemode, c.user_id, c.contact_email_enc, c.contact_email_hash,
       c.contact_phone_enc, c.contact_first_name, c.contact_last_initial, c.locale, c.marketing_consent_at, c.payment_started_at, k.channel, k.notes_for_kitchen, k.user_id AS cart_user_id,
       s.id AS store_id, s.merchant_id, s.accept_timeout_seconds,
       s.review_only AND s.auto_accept AND NOT c.livemode AS test_auto_accept, q.body
     FROM checkouts c JOIN carts k ON k.id = c.cart_id JOIN quotes q ON q.id = c.quote_id JOIN stores s ON s.id = q.store_id
     WHERE c.id = $1 FOR UPDATE OF c, k`, [checkoutId]);
  return rows[0] ?? null;
}

async function customerFor(deps: AuthorizedDeps, tx: PoolClient, c: CheckoutJoin, now: Date): Promise<{ userId: string; name: string; phone: string | null }> {
  const phone = c.contact_phone_enc ? `•••${decryptPii(deps.piiKey, c.contact_phone_enc).slice(-3)}` : null;
  const name = c.contact_first_name ? `${c.contact_first_name} ${c.contact_last_initial ?? ""}`.trim() : null;
  const signedIn = c.user_id ?? c.cart_user_id;
  if (signedIn) {
    const u = await tx.query<{ display_name: string | null }>("SELECT display_name FROM users WHERE id = $1", [signedIn]);
    return { userId: signedIn, name: name ?? u.rows[0]?.display_name ?? "Customer", phone };
  }
  if (!c.contact_email_enc || !c.contact_email_hash || !name) throw new Error("guest checkout authorized without contact details");
  const email = decryptPii(deps.piiKey, c.contact_email_enc);
  return { userId: await lightUserFor(tx, { email, emailHash: c.contact_email_hash, displayName: name, locale: c.locale }, now, uuidv7(now.getTime())), name, phone };
}

/** The session id stored on the checkout, if the PI is that session's own PaymentIntent; null otherwise (a stray hold). */
async function boundSession(deps: AuthorizedDeps, checkoutId: string, piId: string, accountId: string): Promise<string | null | undefined> {
  const { rows } = await deps.pool.query<{ stripe_checkout_session_id: string | null }>(
    "SELECT stripe_checkout_session_id FROM checkouts WHERE id = $1", [checkoutId]);
  if (!rows[0]) return undefined;
  const sessionId = rows[0].stripe_checkout_session_id;
  if (!sessionId) return null;
  const session = await deps.payments.retrieveCheckoutSession(sessionId, accountId);
  return session.paymentIntentId === piId ? sessionId : null;
}

/**
 * A payment from a chat has no page session. It is ours only if the worker wrote this PaymentIntent on the attempt that
 * holds the checkout; a webhook that arrives before that waits instead of deciding (06 §5.9b).
 */
async function boundAttempt(tx: PoolClient, attemptId: string, piId: string): Promise<"OURS" | "WAIT" | "STRAY"> {
  const { rows } = await tx.query<{ pi: string | null }>("SELECT provider_payment_intent_id AS pi FROM saved_payment_attempts WHERE id = $1", [attemptId]);
  const known = rows[0]?.pi ?? null;
  return known === null ? "WAIT" : known === piId ? "OURS" : "STRAY";
}

async function strayHold(tx: PoolClient, c: CheckoutJoin, piId: string, reason: string, now: Date): Promise<Outcome> {
  await openException(tx, {
    orderId: null, storeId: c.store_id, type: "PAYMENT_MISMATCH", severity: "P1", slaMinutes: 30, now,
    details: { checkout_id: c.id, payment_intent_id: piId, problems: [reason] },
  });
  return "STRAY";
}

async function placeOrder(deps: AuthorizedDeps, tx: PoolClient, c: CheckoutJoin, pi: PaymentIntentState, now: Date): Promise<Outcome> {
  try {
    if (c.status !== "AWAITING_PAYMENT") throw new DomainError("AUTHORIZATION_MISMATCH", `checkout is ${c.status}`);
    // Defense in depth for /pay's gate (06 §5.7): an order is never made from a delivery quote without an address.
    if (c.body.fulfillment === "DELIVERY" && quoteKind(c.body) !== "FINAL") throw new DomainError("AUTHORIZATION_MISMATCH", "delivery quote has no address");
    if (!(await creditIsHeld(tx, c.id, c.body.credit_cents))) throw new DomainError("AUTHORIZATION_MISMATCH", "the credit in this price is not set aside");
    completeCheckout("AWAITING_PAYMENT",
      { piStatus: pi.status, amountCents: BigInt(pi.amountCents), currency: pi.currency, accountId: pi.accountId },
      { quoteTotalCents: BigInt(c.body.total_cents), storeAccountId: c.stripe_account_id ?? "" });
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    await tx.query("UPDATE checkouts SET last_payment_error = 'PAYMENT_MISMATCH', version = version + 1 WHERE id = $1", [c.id]);
    await openException(tx, {
      orderId: null, storeId: c.store_id, type: "PAYMENT_MISMATCH", severity: "P1", slaMinutes: 30, now,
      details: { checkout_id: c.id, payment_intent_id: pi.id, problems: error.details["problems"] ?? [error.message] },
    });
    return "MISMATCH";
  }
  const stop = await saleStopped(tx, c.store_id, c.payment_started_at ?? now) ?? (await closedNow(tx, c.store_id, c.body.fulfillment, now) ? "CLOSED" : null);
  if (stop) {
    await refuseHold(tx, { id: c.id, status: "AWAITING_PAYMENT" }, pi, stop, now);
    return "STOPPED";
  }
  const customer = await customerFor(deps, tx, c, now);
  const orderId = uuidv7(now.getTime());
  const { acceptDeadlineAt } = await insertOrderSnapshot(tx, {
    orderId, paymentId: uuidv7(now.getTime()), userId: customer.userId,
    store: { id: c.store_id, merchantId: c.merchant_id, acceptTimeoutSeconds: c.accept_timeout_seconds },
    checkoutId: c.id, cartId: c.cart_id, channel: c.channel, kitchenNote: c.notes_for_kitchen, quoteId: c.quote_id, quote: c.body,
    pickupName: customer.name, phoneMasked: customer.phone, livemode: c.livemode,
    pi: { id: pi.id, accountId: pi.accountId, amountCents: pi.amountCents, captureBefore: pi.captureBefore, card: pi.card }, now,
  });
  if (c.body.credit_cents) await attachCredit(tx, c.id, orderId, now);
  await recordCheckoutConsent(tx, { userId: customer.userId, optedInAt: c.marketing_consent_at, locale: c.locale });
  await tx.query("UPDATE checkouts SET status = 'COMPLETED', stripe_payment_intent_id = $2, version = version + 1 WHERE id = $1", [c.id, pi.id]);
  // CART-012: a guest's finished cart belongs to the account its email made; its token now only reads this order, for 24 h.
  await tx.query(
    `UPDATE carts SET status = $2, updated_at = $3, user_id = COALESCE(user_id, $4),
       claimed_at = CASE WHEN user_id IS NULL THEN $3 ELSE claimed_at END WHERE id = $1`, [c.cart_id, convertCart("LOCKED"), now, customer.userId]);
  await addOrderEvent(tx, { orderId, type: "order.placed", dimension: "FULFILLMENT", to: "PLACED", now, data: { channel: c.channel } });
  await addOrderEvent(tx, { orderId, type: "payment.authorized", dimension: "PAYMENT", to: "AUTHORIZED", now, data: { amount_cents: pi.amountCents } });
  // EC-255: whose phone, email and card this was, so nobody comes back as a new friend.
  await enqueueEffect(tx, { topic: "growth.order_placed", aggregateId: orderId, effectKey: `growth-order:${orderId}`, payload: { order_id: orderId }, availableAt: now });
  // New-order alert for the board's devices and the customer's receipt (08 §6, W4.3). Ids only in payloads.
  await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: orderId, effectKey: `new-order:${orderId}`, payload: { order_id: orderId, template: "order.new", channel: "PUSH" }, availableAt: now });
  // MRC-013: if no screen is open a moment later, the store gets a text.
  await enqueueEffect(tx, { topic: "order.unwatched", aggregateId: orderId, effectKey: `unwatched-check:${orderId}`, payload: { order_id: orderId }, availableAt: new Date(now.getTime() + UNWATCHED_CHECK_MS) });
  await enqueueEffect(tx, { topic: "order.call_store", aggregateId: orderId, effectKey: `call:${orderId}`, payload: { order_id: orderId }, availableAt: new Date(Math.min(now.getTime() + CALL_AFTER_MS, (now.getTime() + acceptDeadlineAt.getTime()) / 2)) });
  await enqueueEffect(tx, { topic: "notify.send", aggregateId: orderId, effectKey: `notify:${orderId}:order.placed`, payload: { order_id: orderId, audience: "CUSTOMER", template: "order.placed" }, availableAt: now });
  // ADR-007: an order nobody accepts in time is voided.
  await enqueueEffect(tx, {
    topic: "order.deadline_timer", aggregateId: orderId, effectKey: `deadline:${orderId}`, payload: { order_id: orderId }, availableAt: acceptDeadlineAt,
  });
  if (c.test_auto_accept) {
    await enqueueEffect(tx, {
      topic: "order.auto_accept", aggregateId: orderId, effectKey: `auto-accept:${orderId}`, payload: { order_id: orderId },
      availableAt: new Date(now.getTime() + TEST_ACCEPT_DELAY_MS),
    });
  }
  return "CREATED";
}

export async function onAuthorized(deps: AuthorizedDeps, paymentIntentId: string, accountId: string): Promise<Outcome> {
  const pi = await deps.payments.retrievePaymentIntent(paymentIntentId, accountId);
  if (pi.status !== "requires_capture") return "NOT_AUTHORIZED"; // a later event (or reconcile) brings the authorization
  const checkoutId = pi.metadata["checkout_id"];
  // Unknown checkout: not voided, since the PI may belong to another environment sharing the account (DECISIONS-LOG).
  if (!checkoutId || !UUID.test(checkoutId)) return "UNKNOWN_CHECKOUT";
  const bound = await boundSession(deps, checkoutId, pi.id, pi.accountId);
  if (bound === undefined) return "UNKNOWN_CHECKOUT";
  const now = deps.clock.now();
  const outcome = await inSystemTx(deps.pool, async (tx): Promise<Outcome> => {
    const c = await loadForOrder(tx, checkoutId);
    if (!c) return "UNKNOWN_CHECKOUT";
    if (await alreadyReleased(tx, pi.id)) return "STOPPED";
    const existing = await tx.query<{ payment_intent_id: string }>(
      "SELECT p.payment_intent_id FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.checkout_id = $1", [c.id]);
    if (existing.rows[0]) {
      return existing.rows[0].payment_intent_id === pi.id ? "DUPLICATE" : strayHold(tx, c, pi.id, "second authorization for a paid checkout", now);
    }
    if (c.saved_attempt_id !== null) {
      const whose = await boundAttempt(tx, c.saved_attempt_id, pi.id);
      if (whose === "WAIT") return "WAIT";
      return whose === "OURS" ? placeOrder(deps, tx, c, pi, now) : strayHold(tx, c, pi.id, "authorization other than the chat payment's own", now);
    }
    if (!bound || bound !== c.stripe_checkout_session_id) return strayHold(tx, c, pi.id, "authorization from a session the checkout no longer uses", now);
    return placeOrder(deps, tx, c, pi, now);
  });
  if (outcome === "MISMATCH" || outcome === "STRAY") {
    const key = outcome === "MISMATCH" ? `void-mismatch:${pi.id}` : `void-stray:${pi.id}`;
    await deps.payments.cancelAuthorization({ paymentIntentId: pi.id, accountId: pi.accountId, reason: "abandoned" }, key);
  }
  deps.logger.info("payments.authorized", { payment_intent_id: pi.id, outcome });
  return outcome;
}
