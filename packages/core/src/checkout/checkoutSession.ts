// The checkout page's own authorization (03 §5.1): the one-time link key is exchanged for an httpOnly cookie; the cookie
// then maps to exactly one cart, and every later request runs as a guest actor scoped to that cart. A checkout UUID
// alone never authorizes anything. A second open of the same link is refused (CHECKOUT_LINK_USED); the person the order
// belongs to can continue on that device by signing in (EC-061).
import { AppError, type CheckoutReview } from "@maple/contracts";
import { withActor } from "@maple/db";
import { MINUTE_MS } from "@maple/domain";
import type { PoolClient } from "pg";
import { customerDbContext, loadCart, loadCartStore, newToken, tokenHash, UUID_RE, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import { trackingToken } from "../orders/index.ts";
import { loadQuote } from "../quote/index.ts";
import { loadCheckout, orderForCart, reviewView, sellerOf, type CheckoutRecord } from "./checkoutRows.ts";
import { deliveryReview } from "./deliveryReview.ts";

export const CHECKOUT_PAGE_SESSION_MS = 30 * MINUTE_MS;
const KEY_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export interface OpenedCheckout {
  readonly review: CheckoutReview;
  /** Raw cookie value; the API sets it httpOnly, Secure, SameSite=Lax, Path=/, Max-Age 30 min. Never logged. */
  readonly sessionToken: string;
  readonly sessionExpiresAt: Date;
}

/** `piiKey` lets the delivery block summarise the confirmed drop-off; without it the summary is null. */
export async function buildReview(tx: PoolClient, checkoutId: string, now: Date, piiKey: Uint8Array | null = null): Promise<CheckoutReview> {
  const checkout = await loadCheckout(tx, checkoutId);
  const cart = await loadCart(tx, checkout.cartId);
  const store = await loadCartStore(tx, cart.id); // readable after the store left the site (EC-243)
  const quote = await loadQuote(tx, checkout.quoteId);
  return reviewView(checkout, store, await sellerOf(tx, checkout.id), quote, cart, await orderForCart(tx, cart.id), await deliveryReview(tx, quote, piiKey, now));
}

export async function openCheckoutSession(deps: CommerceDeps, checkoutId: string, key: string): Promise<OpenedCheckout> {
  if (!UUID_RE.test(checkoutId) || !KEY_SHAPE.test(key)) throw new AppError("NOT_FOUND", "Checkout not found");
  const now = deps.clock.now();
  const sessionToken = newToken();
  const sessionExpiresAt = new Date(now.getTime() + CHECKOUT_PAGE_SESSION_MS);
  const opened = await withActor(deps.pool, { kind: "anonymous" }, async (tx) => {
    const { rows } = await tx.query<{ outcome: "OPENED" | "USED" | "NOT_FOUND" | "EXPIRED"; cart_id: string | null }>(
      "SELECT * FROM checkout_open_link($1, $2, $3, $4, $5)",
      [checkoutId, tokenHash(deps.tokenPepper, "checkout_link", key), tokenHash(deps.tokenPepper, "checkout_page", sessionToken), sessionExpiresAt, now]);
    return rows[0] ?? { outcome: "NOT_FOUND" as const, cart_id: null };
  });
  if (opened.outcome === "USED") throw new AppError("CHECKOUT_LINK_USED", "This link was already opened. Ask the assistant for a new link.");
  if (opened.outcome === "EXPIRED") throw new AppError("CHECKOUT_EXPIRED", "This checkout has expired. Ask the assistant for a new link.");
  if (opened.outcome !== "OPENED" || !opened.cart_id) throw new AppError("NOT_FOUND", "Checkout not found");
  const cartId = opened.cart_id;
  const review = await withActor(deps.pool, customerDbContext({ kind: "guest_cart", cartId }), (tx) => buildReview(tx, checkoutId, now, deps.piiKey));
  return { review, sessionToken, sessionExpiresAt };
}

/** EC-061: opened on another device. The signed-in owner takes the page over; the first device's page session ends. */
export async function resumeCheckoutSession(deps: CommerceDeps, checkoutId: string, userId: string): Promise<OpenedCheckout> {
  const now = deps.clock.now();
  const sessionToken = newToken();
  const sessionExpiresAt = new Date(now.getTime() + CHECKOUT_PAGE_SESSION_MS);
  const cartId = await withActor(deps.pool, customerDbContext({ kind: "user", userId }), async (tx) => {
    const { rows } = await tx.query<{ cart: string | null }>(
      "SELECT checkout_resume($1, $2, $3, $4) AS cart", [checkoutId, tokenHash(deps.tokenPepper, "checkout_page", sessionToken), sessionExpiresAt, now]);
    return rows[0]?.cart ?? null;
  });
  if (!cartId) throw new AppError("NOT_FOUND", "Checkout not found");
  const review = await withActor(deps.pool, customerDbContext({ kind: "guest_cart", cartId }), (tx) => buildReview(tx, checkoutId, now, deps.piiKey));
  return { review, sessionToken, sessionExpiresAt };
}

/** Cookie → actor. Unknown, expired or someone else's cookie: 404, same as a missing checkout (no oracle). */
export async function checkoutActor(deps: CommerceDeps, checkoutId: string, sessionToken: string | undefined): Promise<CustomerActor> {
  if (!sessionToken || !UUID_RE.test(checkoutId) || !KEY_SHAPE.test(sessionToken)) throw new AppError("NOT_FOUND", "Checkout not found");
  const now = deps.clock.now();
  const cartId = await withActor(deps.pool, { kind: "anonymous" }, async (tx) => {
    const { rows } = await tx.query<{ cart: string | null }>(
      "SELECT checkout_session_cart($1, $2, $3) AS cart", [checkoutId, tokenHash(deps.tokenPepper, "checkout_page", sessionToken), now]);
    return rows[0]?.cart ?? null;
  });
  if (!cartId) throw new AppError("NOT_FOUND", "Checkout not found");
  return { kind: "guest_cart", cartId };
}

/**
 * EC-071: between the bank's yes and the webhook the page must not offer to pay again. `false` only when the provider
 * itself says the session is still unpaid; anything we can't know (no session, provider down) stays undefined.
 */
async function paymentReceived(deps: CommerceDeps, c: CheckoutRecord): Promise<boolean | undefined> {
  if (c.status !== "AWAITING_PAYMENT" || !c.sessionId || !c.stripeAccountId || c.provider !== deps.payments.provider) return undefined;
  try {
    return (await deps.payments.retrieveCheckoutSession(c.sessionId, c.stripeAccountId)).status === "complete";
  } catch {
    return undefined;
  }
}

export async function getCheckoutReview(deps: CommerceDeps, actor: CustomerActor, checkoutId: string): Promise<CheckoutReview> {
  const now = deps.clock.now();
  const { review, checkout } = await withActor(deps.pool, customerDbContext(actor), async (tx) => ({
    review: await buildReview(tx, checkoutId, now, deps.piiKey), checkout: await loadCheckout(tx, checkoutId),
  }));
  if (review.order_id) return { ...review, tracking_token: trackingToken(deps.tokenPepper, review.order_id, checkout.cartId) };
  const received = await paymentReceived(deps, checkout);
  return received === undefined ? review : { ...review, payment_received: received };
}
