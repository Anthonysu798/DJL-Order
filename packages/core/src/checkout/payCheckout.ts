// POST /v1/checkouts/{id}/pay (03 §5.2 step 5, 04 §4). Re-validates everything, then creates (or replays) the provider
// session for this checkout version. No transaction is open during the provider call (AGENTS §5). CHK-003: double
// clicks and retries send the same idempotency key, so there is only ever one session — and one PaymentIntent — per version.
import { AppError, type PayCheckoutResponse } from "@maple/contracts";
import { withActor } from "@maple/db";
import { DomainError, quoteKind, quoteLines, startPayment } from "@maple/domain";
import type { PoolClient } from "pg";
import {
  customerDbContext, loadCart, loadCartMenu, loadStore, mappingDomainErrors, type CommerceDeps, type CustomerActor,
} from "../cart/index.ts";
import { assertDeliveryStillOffered } from "../fulfillment/index.ts";
import { asProviderError } from "../payments/index.ts";
import { assertCheckoutsOpen, assertOrderable, loadQuote, quoteHash, storePaymentsAccount } from "../quote/index.ts";
import { loadCheckout, needsContact, type CheckoutRecord } from "./checkoutRows.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { decryptPii } from "../pii/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { buildSessionRequest, sessionIdempotencyKey } from "./sessionRequest.ts";

const READINESS_CACHE_MS = 60_000;
/** CHK-008 (first gate): a checkout re-priced or restarted this often is treated as abuse. Velocity gates land in M6. */
const MAX_PAYMENT_ATTEMPTS = 20;

function assertPayable(c: CheckoutRecord, now: Date): void {
  if (c.status === "COMPLETED") throw new AppError("CART_LOCKED", "This order is already paid", { reason: "PAID" });
  if (c.status !== "OPEN" && c.status !== "AWAITING_PAYMENT") throw new AppError("INVALID_TRANSITION", "This checkout is closed", { status: c.status });
  if (c.expiresAt <= now) throw new AppError("CHECKOUT_EXPIRED", "This checkout has expired. Ask the assistant for a new link.");
  if (c.paymentAttempt >= MAX_PAYMENT_ATTEMPTS) throw new AppError("RATE_LIMITED", "Too many attempts on this checkout; start a new one");
}

/** Everything QUOTE-004 checks, plus: quote unexpired, stored hash still matches the stored body, cart unchanged. */
async function prepare(deps: CommerceDeps, tx: PoolClient, checkoutId: string, now: Date) {
  const checkout = await loadCheckout(tx, checkoutId, true);
  assertPayable(checkout, now);
  const quote = await loadQuote(tx, checkout.quoteId);
  if (!quoteHash(quote.body).equals(quote.hash)) throw new AppError("QUOTE_MISMATCH", "This price could not be verified; refresh it");
  if (quote.expiresAt <= now) throw new AppError("QUOTE_EXPIRED", "This price has expired; refresh it");
  const delivery = quote.body.fulfillment === "DELIVERY";
  // 06 §5.7: a PROVISIONAL (no address) quote is never payable; the page collects the address first.
  if (delivery && quoteKind(quote.body) !== "FINAL") throw new AppError("ADDRESS_REQUIRED", "Add the delivery address first");
  if (needsContact(checkout, delivery)) {
    throw new AppError("VALIDATION_FAILED", "Add your contact details first", { reason: delivery ? "PHONE_REQUIRED" : "CONTACT_REQUIRED" });
  }
  const cart = await loadCart(tx, checkout.cartId);
  if (cart.status !== "LOCKED" || cart.revision !== quote.cartRevision) throw new AppError("QUOTE_MISMATCH", "The cart changed after this price");
  const store = await loadStore(tx, { id: cart.storeId }, now, "ANY");
  await assertCheckoutsOpen(tx, store);
  const { account } = await assertOrderable(tx, store, quote.body.fulfillment, cart.channel, now);
  if (delivery) {
    await assertDeliveryStillOffered(tx, {
      quoteId: quote.id, cartId: cart.id, storeId: store.id, deliveryQuoteId: quote.body.delivery_quote_id,
      provider: deps.fulfillment?.courier?.provider ?? null, piiKey: deps.piiKey,
    });
  }
  if (account.provider !== deps.payments.provider) throw new AppError("MERCHANT_PAYMENTS_UNAVAILABLE", "Payments are not set up for this restaurant");
  const { menu } = await loadCartMenu(tx, store, now);
  await mappingDomainErrors(async () => quoteLines(menu, cart.draft.lines)); // CHK-005: sold out since the quote → refuse
  let startedAt = checkout.paymentStartedAt;
  if (checkout.status === "OPEN" || !startedAt) {
    if (checkout.status === "OPEN") await mappingDomainErrors(async () => startPayment(checkout.status));
    startedAt = now;
    await tx.query(
      `UPDATE checkouts SET status = 'AWAITING_PAYMENT', payment_started_at = $2, stripe_account_id = $3, payment_provider = $4,
         version = version + 1 WHERE id = $1`,
      [checkout.id, now, account.accountId, account.provider]);
  }
  const email = checkout.contactEmailEnc ? decryptPii(deps.piiKey, checkout.contactEmailEnc) : null;
  const request = buildSessionRequest({
    checkoutId: checkout.id, accountId: account.accountId, quote, customerEmail: email, paymentStartedAt: startedAt,
    webOrigin: deps.webOrigin, env: deps.env,
  });
  return { request, version: checkout.paymentAttempt, total: quote.body.total_cents };
}

const noCards = () => new AppError("MERCHANT_PAYMENTS_UNAVAILABLE", "This restaurant cannot take card payments right now");

/** The restaurant's payment account, read as this customer: somebody else's checkout is NOT_FOUND here. */
async function payingAccount(deps: CommerceDeps, actor: CustomerActor, checkoutId: string) {
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const checkout = await loadCheckout(tx, checkoutId);
    const cart = await loadCart(tx, checkout.cartId);
    return storePaymentsAccount(tx, cart.storeId);
  });
}

/** 04 §2: card_payments must be active right now; the stored status is trusted for 60 s. */
async function assertAccountReady(deps: CommerceDeps, account: Awaited<ReturnType<typeof payingAccount>>, now: Date): Promise<void> {
  if (!account || account.cardPaymentsStatus !== "active") throw noCards();
  const fresh = account.readinessCheckedAt !== null && now.getTime() - account.readinessCheckedAt.getTime() < READINESS_CACHE_MS;
  if (fresh || account.provider !== deps.payments.provider) return;
  if ((await deps.payments.accountReadiness(account.accountId)).cardPayments !== "active") throw noCards();
}

/** A definitive "no session was created" rolls the version back to OPEN; an unknown outcome keeps it for a same-key retry. */
async function sessionFailed(deps: CommerceDeps, actor: CustomerActor, checkoutId: string, version: number, error: unknown): Promise<unknown> {
  const provider = asProviderError(error);
  if (!provider) return error;
  if (provider.kind === "UNKNOWN_OUTCOME" || provider.kind === "RATE_LIMITED") {
    return new AppError("PROVIDER_UNAVAILABLE", "The payment service is slow to respond; try again", { retry_same_request: true });
  }
  await withActor(deps.pool, customerDbContext(actor), async (tx) => {
    await tx.query(
      `UPDATE checkouts SET status = 'OPEN', payment_started_at = NULL, stripe_checkout_session_id = NULL,
         payment_attempt = payment_attempt + 1, version = version + 1
       WHERE id = $1 AND payment_attempt = $2 AND status = 'AWAITING_PAYMENT' AND stripe_checkout_session_id IS NULL`, [checkoutId, version]);
  });
  if (provider.kind === "AUTH" || provider.kind === "NOT_FOUND") return new AppError("MERCHANT_PAYMENTS_UNAVAILABLE", "Payments are not set up for this restaurant");
  return new AppError("PROVIDER_UNAVAILABLE", "We couldn't start the payment; try again", { provider_code: provider.providerCode });
}

/** EC-044: lines that don't add up to the total are our bug. Nobody is charged, and staff get an email to fix it. */
async function pricingFailed(deps: CommerceDeps, actor: CustomerActor, checkoutId: string, now: Date, error: unknown): Promise<unknown> {
  if (!(error instanceof DomainError) || error.code !== "LINE_ITEMS_MISMATCH") return error;
  await withActor(deps.pool, customerDbContext(actor), (tx) => enqueueEffect(tx, {
    topic: "admin.alert", aggregateId: checkoutId, effectKey: `pricing:${checkoutId}`, availableAt: now,
    payload: { template: "admin.pricing", key: checkoutId, scope: `${String(error.details["sum"])} / ${String(error.details["total"])}` },
  }));
  return new AppError("INTERNAL_PRICING_ERROR", "This price doesn't add up, so we haven't charged you. We're looking into it.");
}

/** One person pressing Pay needs a handful of tries a minute; each one is a call to the payment company. */
const PAY_LIMIT: SharedLimit = { name: "checkout.pay", max: 12, windowMs: 60_000 };

export async function payCheckout(deps: CommerceDeps, actor: CustomerActor, checkoutId: string): Promise<PayCheckoutResponse> {
  const now = deps.clock.now();
  const account = await payingAccount(deps, actor, checkoutId); // RLS proves the checkout is the actor's
  const retry = await hitSharedLimit({ pool: deps.pool }, PAY_LIMIT, checkoutId); // before any call to the payment company
  if (retry !== null) throw new AppError("RATE_LIMITED", "Too many tries. Wait a moment and try again.", { retry_after_s: retry });
  await assertAccountReady(deps, account, now);
  const prepared = await withActor(deps.pool, customerDbContext(actor), (tx) => prepare(deps, tx, checkoutId, now))
    .catch(async (error: unknown) => { throw await pricingFailed(deps, actor, checkoutId, now, error); });
  let session;
  try {
    session = await deps.payments.createCheckoutSession(prepared.request, sessionIdempotencyKey(checkoutId, prepared.version));
  } catch (error) {
    throw await sessionFailed(deps, actor, checkoutId, prepared.version, error);
  }
  const recorded = await withActor(deps.pool, customerDbContext(actor), async (tx) => (await tx.query(
    "UPDATE checkouts SET stripe_checkout_session_id = $3, livemode = $4, version = version + 1 WHERE id = $1 AND payment_attempt = $2 AND status = 'AWAITING_PAYMENT'",
    [checkoutId, prepared.version, session.id, session.livemode])).rowCount === 1);
  if (!recorded) {
    // The attempt moved on while Stripe answered (a concurrent reset or re-bind): this session is on no row, so nobody may
    // pay it. Expire it and hand out no client secret (security review M1).
    const { status } = await deps.payments.expireCheckoutSession(session.id, prepared.request.accountId);
    if (status === "complete") throw new AppError("CART_LOCKED", "This order is already paid", { reason: "PAID" });
    throw new AppError("CART_LOCKED", "This checkout changed while the payment was starting; try again", { reason: "PAYMENT_IN_PROGRESS" });
  }
  return {
    provider: deps.payments.provider, client_secret: session.clientSecret, stripe_account_id: prepared.request.accountId,
    publishable_key: deps.payments.publishableKey, total_cents: prepared.total, livemode: session.livemode,
  };
}
