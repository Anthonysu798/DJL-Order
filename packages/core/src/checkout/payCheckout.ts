// POST /v1/checkouts/{id}/pay (03 §5.2 step 5, 04 §4). Re-validates everything, then creates (or replays) the provider
// session for this checkout version. No transaction is open during the provider call (AGENTS §5). CHK-003: double
// clicks and retries send the same idempotency key, so there is only ever one session — and one PaymentIntent — per version.
import { AppError, type PayCheckoutResponse } from "@maple/contracts";
import { withActor } from "@maple/db";
import { DomainError, startPayment } from "@maple/domain";
import type { PoolClient } from "pg";
import { customerDbContext, loadCart, loadSellingStore, mappingDomainErrors, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import { asProviderError } from "../payments/index.ts";
import { storePaymentsAccount } from "../quote/index.ts";
import { loadCheckout } from "./checkoutRows.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { decryptPii } from "../pii/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { reserveCredit } from "../credits/index.ts";
import { buildSessionRequest, sessionIdempotencyKey } from "./sessionRequest.ts";
import { assertStillPayable } from "./stillPayable.ts";

const READINESS_CACHE_MS = 60_000;
async function prepare(deps: CommerceDeps, tx: PoolClient, checkoutId: string, now: Date) {
  const checkout = await loadCheckout(tx, checkoutId, true);
  const { quote, account, store } = await assertStillPayable(deps, tx, checkout, now);
  let startedAt = checkout.paymentStartedAt;
  if (checkout.status === "OPEN" || !startedAt) {
    if (checkout.status === "OPEN") await mappingDomainErrors(async () => startPayment(checkout.status));
    startedAt = now;
    await tx.query(
      `UPDATE checkouts SET status = 'AWAITING_PAYMENT', payment_started_at = $2, stripe_account_id = $3, payment_provider = $4,
         version = version + 1 WHERE id = $1`,
      [checkout.id, now, account.accountId, account.provider]);
  }
  await reserveCredit(tx, checkout.id, quote.body.credit_cents, store, now); // EC-251: in the same transaction as the start
  // S6: the terms in force at this tap. Every tap counts, also one that gets the same payment form again.
  await tx.query("UPDATE checkouts SET terms_version = $2, version = version + 1 WHERE id = $1 AND terms_version IS DISTINCT FROM $2", [checkout.id, deps.termsVersion]);
  const email = checkout.contactEmailEnc ? decryptPii(deps.piiKey, checkout.contactEmailEnc) : null;
  const request = buildSessionRequest({
    checkoutId: checkout.id, accountId: account.accountId, quote, customerEmail: email, paymentStartedAt: startedAt,
    webOrigin: deps.webOrigin, env: deps.env,
  });
  return { request, version: checkout.paymentAttempt, total: quote.body.total_cents };
}

const noCards = () => new AppError("MERCHANT_PAYMENTS_UNAVAILABLE", "This restaurant cannot take card payments right now");

/** The restaurant's payment account, read as this customer: somebody else's checkout is NOT_FOUND here. */
async function payingAccount(deps: CommerceDeps, actor: CustomerActor, checkoutId: string, now: Date) {
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const checkout = await loadCheckout(tx, checkoutId);
    const cart = await loadCart(tx, checkout.cartId);
    const account = await storePaymentsAccount(tx, cart.storeId);
    if (account) return account;
    if (checkout.status === "COMPLETED") throw new AppError("CART_LOCKED", "This order is already paid", { reason: "PAID" });
    await loadSellingStore(tx, cart, now); // a stopped store hides its account too: say paused, not "card payments" (EC-243)
    return null;
  });
}

/** 04 §2: card_payments must be active right now; the stored status is trusted for 60 s. */
async function assertAccountReady(deps: CommerceDeps, account: Awaited<ReturnType<typeof payingAccount>>, now: Date): Promise<void> {
  if (!account || account.cardPaymentsStatus !== "active") throw noCards();
  const fresh = account.readinessCheckedAt !== null && now.getTime() - account.readinessCheckedAt.getTime() < READINESS_CACHE_MS;
  if (fresh || account.provider !== deps.payments.provider) return;
  let ready;
  try {
    ready = await deps.payments.accountReadiness(account.accountId);
  } catch (error) {
    const provider = asProviderError(error);
    if (!provider) throw error;
    if (provider.kind === "AUTH" || provider.kind === "NOT_FOUND") throw noCards(); // the restaurant left Stripe, or us
    throw new AppError("PROVIDER_UNAVAILABLE", "The payment service is slow to respond; try again", { retry_same_request: true });
  }
  if (ready.cardPayments !== "active") throw noCards();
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
       WHERE id = $1 AND payment_attempt = $2 AND status = 'AWAITING_PAYMENT' AND stripe_checkout_session_id IS NULL AND saved_attempt_id IS NULL`, [checkoutId, version]);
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
  const account = await payingAccount(deps, actor, checkoutId, now); // RLS proves the checkout is the actor's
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
