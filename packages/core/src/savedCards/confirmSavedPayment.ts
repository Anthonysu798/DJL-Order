// The person tapped Pay in the chat (06 §5.9b). One transaction uses up the code, repeats every check of the payment page,
// takes the checkout and queues the charge; the worker sends it after commit. The same code again only reads how it went,
// so a double tap, a retry or a copied request can never pay twice.
import { AppError } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { chargedState, startPayment, type ChargedState, type OrderDimensions } from "@maple/domain";
import type { ClientBase, PoolClient } from "pg";
import { mappingDomainErrors, tokenHash, type CommerceDeps } from "../cart/index.ts";
import { assertStillPayable, bindCheckout, expireStalePayment, loadCheckout } from "../checkout/index.ts";
import { reserveCredit } from "../credits/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { encryptPii } from "../pii/index.ts";
import { maskEmail } from "../team/index.ts";
import { chatPaymentOn, own } from "./manageCards.ts";
import { lastOwnContact, refusalFor, switchOf, type ChatApp } from "./offerSavedPay.ts";
import { readSavedCards } from "./savedCardRows.ts";

export interface SavedPayTap {
  readonly userId: string; readonly app: ChatApp; readonly cartId: string; readonly quoteId: string; readonly quoteHash: string;
  readonly cardId: string; readonly code: string | undefined;
}

export interface SavedPaymentState {
  readonly state: "SENDING" | "PLACED" | "PAY_ON_PAGE";
  readonly charged: ChargedState;
  readonly totalCents: number;
  readonly order: { readonly id: string; readonly shortCode: string } | null;
  readonly reason: "DECLINED" | "BANK_CHECK" | "NOT_SENT" | null;
  readonly startedAt: Date;
}

const onPage = (reason: string) => new AppError("REQUIRES_CHECKOUT_PAGE", "This order has to be paid on the payment page.", { reason });

interface Confirmation { id: string; channel: ChatApp; cart_id: string; quote_id: string; saved_method_id: string; amount_cents: number; expires_at: Date; used_at: Date | null }

/** The code must be this person's and match everything they were shown. Any difference is answered the same way. */
async function confirmationOf(deps: CommerceDeps, tx: ClientBase, tap: SavedPayTap, lock: boolean): Promise<Confirmation> {
  const { rows } = tap.code === undefined ? { rows: [] } : await tx.query<Confirmation>(
    `SELECT id, channel, cart_id, quote_id, saved_method_id, amount_cents, expires_at, used_at FROM saved_payment_confirmations
      WHERE code_hash = $1 AND user_id = $2${lock ? " FOR UPDATE" : ""}`, [tokenHash(deps.tokenPepper, "saved_pay", tap.code), tap.userId]);
  const c = rows[0];
  if (!c || c.channel !== tap.app || c.cart_id !== tap.cartId || c.quote_id !== tap.quoteId || c.saved_method_id !== tap.cardId) {
    throw new AppError("CONFIRMATION_REQUIRED", "The person has to tap Pay on the order card.");
  }
  return c;
}

async function readState(tx: ClientBase, confirmationId: string): Promise<SavedPaymentState> {
  const { rows } = await tx.query<{
    status: string; failure_code: string | null; amount_cents: number; created_at: Date; order_id: string | null; short_code: string;
    payment: OrderDimensions["payment"]; refund: OrderDimensions["refund"]; total: string;
  }>(
    `SELECT a.status, a.failure_code, a.amount_cents, a.created_at, o.id AS order_id, o.short_code, o.payment_status AS payment, o.refund_status AS refund, o.total_cents AS total
       FROM saved_payment_attempts a LEFT JOIN orders o ON o.checkout_id = a.checkout_id WHERE a.confirmation_id = $1`, [confirmationId]);
  const a = rows[0];
  if (!a) throw new AppError("NOT_FOUND", "Payment not found");
  const base = { charged: "NOT_CHARGED" as const, totalCents: a.amount_cents, order: null, reason: null, startedAt: a.created_at };
  if (a.order_id) return { ...base, state: "PLACED", charged: chargedState({ payment: a.payment, refund: a.refund }), order: { id: a.order_id, shortCode: a.short_code } };
  if (a.status === "NEEDS_PAGE") return { ...base, state: "PAY_ON_PAGE", reason: "BANK_CHECK" };
  if (a.status === "DECLINED") return { ...base, state: "PAY_ON_PAGE", reason: a.failure_code === "NOT_SENT" ? "NOT_SENT" : "DECLINED" };
  return { ...base, state: "SENDING" };
}

/** Receipts and the pickup name need contact details; they come from the person's own account, never from the chat. */
async function useOwnContact(deps: CommerceDeps, tx: PoolClient, checkoutId: string, userId: string, delivery: boolean): Promise<void> {
  const { rows } = await tx.query<{ email: string | null }>("SELECT email FROM users WHERE id = $1", [userId]);
  const email = rows[0]?.email;
  if (!email) throw onPage("NO_EMAIL"); // nobody could be told about the payment
  const known = await lastOwnContact(tx, userId);
  await tx.query(
    `UPDATE checkouts SET contact_email_enc = $2, contact_email_hash = $3, contact_email_masked = $4, contact_phone_enc = $5, contact_first_name = $6,
       contact_last_initial = $7, marketing_opt_in = false, marketing_consent_at = NULL, version = version + 1 WHERE id = $1`,
    [checkoutId, encryptPii(deps.piiKey, email), deps.emailHash(email), maskEmail(email), delivery ? known?.phoneEnc ?? null : null,
      known?.firstName ?? null, known?.lastInitial ?? null]);
}

async function take(deps: CommerceDeps, tx: PoolClient, tap: SavedPayTap, c: Confirmation, now: Date): Promise<void> {
  if (c.expires_at <= now) throw new AppError("QUOTE_EXPIRED", "This price has expired; get a new quote");
  if (!(await chatPaymentOn(tx, switchOf(tap.app)))) throw onPage("OFF");
  const bound = await bindCheckout(deps, tx, { quote_id: tap.quoteId, quote_hash: tap.quoteHash }, now);
  const card = (await readSavedCards(tx, tap.userId, true)).find((x) => x.id === c.saved_method_id) ?? null;
  const refusal = await refusalFor(tx, tap.userId, bound.quote, card, now);
  if (refusal) throw onPage(refusal);
  if (bound.quote.body.total_cents !== c.amount_cents) throw new AppError("QUOTE_MISMATCH", "This price is out of date; get a new quote");
  await useOwnContact(deps, tx, bound.id, tap.userId, bound.quote.body.fulfillment === "DELIVERY");
  const checkout = await loadCheckout(tx, bound.id, true);
  const { account, quote, store } = await assertStillPayable(deps, tx, checkout, now);
  await mappingDomainErrors(async () => startPayment(checkout.status));
  const attemptId = uuidv7(now.getTime());
  await tx.query(
    `INSERT INTO saved_payment_attempts (id, checkout_id, payment_attempt, user_id, saved_method_id, confirmation_id, amount_cents, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)`, [attemptId, checkout.id, checkout.paymentAttempt, tap.userId, c.saved_method_id, c.id, c.amount_cents, now]);
  await tx.query(
    `UPDATE checkouts SET status = 'AWAITING_PAYMENT', payment_started_at = $2, stripe_account_id = $3, payment_provider = $4, saved_attempt_id = $5, terms_version = $6,
       version = version + 1 WHERE id = $1`, [checkout.id, now, account.accountId, account.provider, attemptId, deps.termsVersion]);
  await reserveCredit(tx, checkout.id, quote.body.credit_cents, store, now); // the same as on the page (EC-251)
  await tx.query("UPDATE saved_payment_confirmations SET used_at = $2 WHERE id = $1", [c.id, now]);
  await enqueueEffect(tx, {
    topic: "payment.saved_charge", aggregateId: checkout.id, effectKey: `saved:${checkout.id}:${checkout.paymentAttempt}`, availableAt: now, payload: { attempt_id: attemptId },
  });
}

export async function confirmSavedPayment(deps: CommerceDeps, tap: SavedPayTap): Promise<SavedPaymentState> {
  const already = () => withActor(deps.pool, own(tap.userId), async (tx) => {
    const c = await confirmationOf(deps, tx, tap, false);
    if (c.used_at) return readState(tx, c.id);
    if (c.expires_at <= deps.clock.now()) throw new AppError("QUOTE_EXPIRED", "This price has expired; get a new quote");
    return null;
  });
  const before = await already();
  if (before) return before;
  try {
    await expireStalePayment(deps, { kind: "user", userId: tap.userId }, tap.quoteId); // a payment page left open for this cart
  } catch (error) {
    // The payment in progress may be this very tap, sent twice: then the answer is how it goes, not an error.
    const meanwhile = error instanceof AppError && error.code === "CART_LOCKED" ? await already() : null;
    if (meanwhile) return meanwhile;
    throw error;
  }
  const now = deps.clock.now();
  return withActor(deps.pool, own(tap.userId), async (tx) => {
    // One tap of a person at a time, so two at once cannot both pass the daily limit.
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`saved-pay:${tap.userId}`]);
    const c = await confirmationOf(deps, tx, tap, true);
    if (!c.used_at) await take(deps, tx, tap, c, now);
    return readState(tx, c.id);
  });
}
