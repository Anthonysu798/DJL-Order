// POST /v1/checkouts (03 §5.1). CHK-001: no Stripe object is created here. The one-time link key is returned in the URL
// fragment and stored only as an HMAC. checkouts.cart_id is UNIQUE, so a later checkout for the same cart re-binds the
// same row (version + 1). CHK-002: an unpaid Stripe session is expired *before* the row is re-bound, never after —
// for the same quote too (an agent retry), so no earlier session stays payable (security review H1).
import { timingSafeEqual } from "node:crypto";
import { AppError, LOCALE_URL_PREFIX, type CreateCheckoutBody, type CreateCheckoutResponse, type LocaleCodeValue } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { MINUTE_MS, lockCart, supersedeCheckout } from "@maple/domain";
import type { PoolClient } from "pg";
import {
  assertCartLive, customerDbContext, loadCart, loadSellingStore, mappingDomainErrors, newToken, setCartStatus, tokenHash,
  type CommerceDeps, type CustomerActor,
} from "../cart/index.ts";
import { assertCheckoutsOpen, assertOrderable, loadQuote, type QuoteRecord } from "../quote/index.ts";
import { checkoutByCart, type CheckoutRecord } from "./checkoutRows.ts";
import { expireOpenSession } from "./expireOpenSession.ts";

const GRACE_MS = 15 * MINUTE_MS;
const MAX_LIFETIME_MS = 45 * MINUTE_MS;

export function checkoutExpiry(quote: QuoteRecord, now: Date): Date {
  return new Date(Math.min(quote.expiresAt.getTime() + GRACE_MS, now.getTime() + MAX_LIFETIME_MS));
}

/** Constant-time hash check (QUOTE-002): the caller must present the exact quote it showed the customer. */
export function assertQuoteHash(quote: QuoteRecord, presentedHex: string): void {
  const presented = Buffer.from(presentedHex, "hex");
  if (presented.length !== quote.hash.length || !timingSafeEqual(presented, quote.hash)) {
    throw new AppError("QUOTE_MISMATCH", "This price is out of date; get a new quote");
  }
}

async function bind(tx: PoolClient, existing: CheckoutRecord | null, row: {
  id: string; cartId: string; quote: QuoteRecord; keyHash: Buffer; livemode: boolean; expiresAt: Date; userId: string | null; now: Date;
  locale: LocaleCodeValue | null;
}): Promise<string> {
  if (!existing) {
    await tx.query(
      `INSERT INTO checkouts (id, cart_id, quote_id, user_id, link_token_hash, status, livemode, expires_at, created_at, locale)
       VALUES ($1, $2, $3, $4, $5, 'OPEN', $6, $7, $8, $9)`,
      [row.id, row.cartId, row.quote.id, row.userId, row.keyHash, row.livemode, row.expiresAt, row.now, row.locale]);
    return row.id;
  }
  // A live OPEN checkout moves to a new quote (CHK-002); terminal rows (expired, abandoned, superseded) start over as a new version.
  if (existing.status === "OPEN" && existing.quoteId !== row.quote.id) await mappingDomainErrors(async () => supersedeCheckout(existing.status, true));
  await tx.query(
    `UPDATE checkouts SET quote_id = $2, link_token_hash = $3, link_token_used_at = NULL, status = 'OPEN', livemode = $4, expires_at = $5,
       stripe_checkout_session_id = NULL, saved_attempt_id = NULL, stripe_payment_intent_id = NULL, payment_started_at = NULL, last_payment_error = NULL, terms_version = NULL,
       page_session_hash = NULL, page_session_expires_at = NULL, -- a new link signs the old page out (review L2)
       payment_attempt = payment_attempt + 1, version = version + 1, locale = COALESCE($6, locale)
     WHERE id = $1`,
    [existing.id, row.quote.id, row.keyHash, row.livemode, row.expiresAt, row.locale]);
  return existing.id;
}

/** Step 1 (no transaction held during the provider call): expire an unpaid session from an earlier version. */
export async function expireStalePayment(deps: CommerceDeps, actor: CustomerActor, quoteId: string): Promise<void> {
  const stale = await withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const quote = await loadQuote(tx, quoteId);
    const existing = await checkoutByCart(tx, quote.cartId);
    return existing && existing.status === "AWAITING_PAYMENT" ? existing : null;
  });
  if (stale) await expireOpenSession(deps, actor, stale);
}

/** Step 2: locks the cart and gives it an OPEN checkout for exactly this quote, with a new link key. */
export async function bindCheckout(deps: CommerceDeps, tx: PoolClient, body: CreateCheckoutBody, now: Date) {
  const quote = await loadQuote(tx, body.quote_id);
  assertQuoteHash(quote, body.quote_hash);
  if (quote.expiresAt <= now) throw new AppError("QUOTE_EXPIRED", "This price has expired; get a new quote");
  const cart = await loadCart(tx, quote.cartId, true);
  assertCartLive(cart, now);
  if (cart.revision !== quote.cartRevision) throw new AppError("QUOTE_MISMATCH", "The cart changed after this quote");
  const existing = await checkoutByCart(tx, cart.id);
  if (existing?.status === "COMPLETED") throw new AppError("CART_LOCKED", "This cart has already been paid for");
  if (existing?.status === "AWAITING_PAYMENT") { // a payment started after step 1
    throw new AppError("CART_LOCKED", "A payment is in progress for this cart", { reason: "PAYMENT_IN_PROGRESS" });
  }
  if (cart.status === "OPEN") await setCartStatus(tx, cart.id, await mappingDomainErrors(async () => lockCart(cart.status)), now);
  else if (cart.status !== "LOCKED") throw new AppError("CART_LOCKED", "This cart can no longer be checked out", { status: cart.status });
  const store = await loadSellingStore(tx, cart, now);
  await assertCheckoutsOpen(tx, store);
  const orderable = await assertOrderable(tx, store, quote.body.fulfillment, cart.channel, now);
  const key = newToken();
  const expiresAt = checkoutExpiry(quote, now);
  const id = await bind(tx, existing, {
    id: uuidv7(now.getTime()), cartId: cart.id, quote, keyHash: tokenHash(deps.tokenPepper, "checkout_link", key),
    livemode: orderable.account.livemode, expiresAt, userId: cart.userId, now, locale: body.locale ?? null,
  });
  return { id, key, expiresAt, store, quote };
}

export async function createCheckout(deps: CommerceDeps, actor: CustomerActor, body: CreateCheckoutBody): Promise<CreateCheckoutResponse> {
  await expireStalePayment(deps, actor, body.quote_id);
  const now = deps.clock.now();
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const { id, key, expiresAt, store, quote } = await bindCheckout(deps, tx, body, now);
    // 07 §8: the link opens in the conversation's language; the key stays in the fragment (03 §5.1).
    const prefix = body.locale && body.locale !== "en-CA" ? `/${LOCALE_URL_PREFIX[body.locale]}` : "";
    return {
      checkout_id: id, checkout_url: `${deps.webOrigin}${prefix}/c/${id}#k=${key}`, expires_at: expiresAt.toISOString(),
      total_cents: quote.body.total_cents, store_name: store.name,
    };
  });
}
