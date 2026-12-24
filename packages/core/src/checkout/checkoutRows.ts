// Checkout rows and the review projection (03 §5.2 step 1): store, quote amounts, expiry, what is still needed.
// No PSP secrets and no full contact details are ever part of the projection.
import { AppError, type CheckoutDeliveryView, type CheckoutReview } from "@maple/contracts";
import type { CheckoutStatus } from "@maple/domain";
import type { ClientBase } from "pg";
import type { CartRecord, CartStore } from "../cart/index.ts";
import { quoteView, type QuoteRecord } from "../quote/index.ts";

export interface CheckoutRecord {
  readonly id: string;
  readonly cartId: string;
  readonly quoteId: string;
  readonly userId: string | null;
  readonly status: CheckoutStatus;
  readonly version: number;
  /** Provider idempotency counter (0016): bumps only when a new payment attempt starts. */
  readonly paymentAttempt: number;
  readonly expiresAt: Date;
  readonly livemode: boolean;
  readonly stripeAccountId: string | null;
  readonly sessionId: string | null;
  readonly provider: "stripe" | "mock" | null;
  readonly paymentStartedAt: Date | null;
  readonly contactEmailEnc: Buffer | null;
  readonly contactEmailMasked: string | null;
  readonly contactFirstName: string | null;
  readonly contactLastInitial: string | null;
  /** Whether a phone was given (the value itself stays encrypted and is read only by the worker). */
  readonly contactPhoneEnc: Buffer | null;
  readonly lastPaymentError: string | null;
  /** The payment from a chat that holds this checkout right now (0052). */
  readonly savedAttemptId: string | null;
}

interface CheckoutRowDb {
  id: string; cart_id: string; quote_id: string; user_id: string | null; status: CheckoutStatus; version: number; payment_attempt: number; expires_at: Date;
  livemode: boolean; stripe_account_id: string | null; stripe_checkout_session_id: string | null; payment_provider: "stripe" | "mock" | null;
  payment_started_at: Date | null; contact_email_enc: Buffer | null; contact_email_masked: string | null; contact_first_name: string | null;
  contact_last_initial: string | null; contact_phone_enc: Buffer | null; last_payment_error: string | null; saved_attempt_id: string | null;
}

export const CHECKOUT_COLUMNS = `id, cart_id, quote_id, user_id, status, version, payment_attempt, expires_at, livemode, stripe_account_id, stripe_checkout_session_id,
  payment_provider, payment_started_at, contact_email_enc, contact_email_masked, contact_first_name, contact_last_initial, contact_phone_enc, last_payment_error, saved_attempt_id`;

export function toCheckoutRecord(r: CheckoutRowDb): CheckoutRecord {
  return {
    id: r.id, cartId: r.cart_id, quoteId: r.quote_id, userId: r.user_id, status: r.status, version: r.version, paymentAttempt: r.payment_attempt, expiresAt: r.expires_at,
    livemode: r.livemode, stripeAccountId: r.stripe_account_id, sessionId: r.stripe_checkout_session_id, provider: r.payment_provider,
    paymentStartedAt: r.payment_started_at, contactEmailEnc: r.contact_email_enc, contactEmailMasked: r.contact_email_masked,
    contactFirstName: r.contact_first_name, contactLastInitial: r.contact_last_initial, contactPhoneEnc: r.contact_phone_enc, lastPaymentError: r.last_payment_error, savedAttemptId: r.saved_attempt_id,
  };
}

export async function loadCheckout(tx: ClientBase, checkoutId: string, lock = false): Promise<CheckoutRecord> {
  const { rows } = await tx.query<CheckoutRowDb>(`SELECT ${CHECKOUT_COLUMNS} FROM checkouts WHERE id = $1${lock ? " FOR UPDATE" : ""}`, [checkoutId]);
  const r = rows[0];
  if (!r) throw new AppError("NOT_FOUND", "Checkout not found");
  return toCheckoutRecord(r);
}

export async function checkoutByCart(tx: ClientBase, cartId: string): Promise<CheckoutRecord | null> {
  const { rows } = await tx.query<CheckoutRowDb>(`SELECT ${CHECKOUT_COLUMNS} FROM checkouts WHERE cart_id = $1 FOR UPDATE`, [cartId]);
  return rows[0] ? toCheckoutRecord(rows[0]) : null;
}

export interface PlacedOrderRef { readonly id: string; readonly shortCode: string }

/** The order created from this checkout's cart, once the authorization webhook has run (03 §5.2 step 6). */
export async function orderForCart(tx: ClientBase, cartId: string): Promise<PlacedOrderRef | null> {
  const { rows } = await tx.query<{ id: string; short_code: string }>("SELECT id, short_code FROM orders WHERE cart_id = $1", [cartId]);
  const row = rows[0];
  return row ? { id: row.id, shortCode: row.short_code } : null;
}

/** Guests give email + name; delivery also needs a phone for the courier (03 §5.2 step 2), linked users included. */
export function needsContact(c: CheckoutRecord, delivery = false): boolean {
  if (delivery && c.contactPhoneEnc === null) return true;
  return c.userId === null && (c.contactEmailEnc === null || c.contactFirstName === null);
}

/** The restaurant is the seller (04 §3.1). `checkout_seller` answers only to the holder of this checkout's cart (S6). */
export async function sellerOf(tx: ClientBase, checkoutId: string): Promise<CheckoutReview["seller"]> {
  const { rows } = await tx.query<{ legal_name: string; address: string; city: string; province: string; postal_code: string; phone: string }>(
    "SELECT legal_name, address, city, province, postal_code, phone FROM checkout_seller($1)", [checkoutId]);
  const s = rows[0];
  if (!s) throw new AppError("NOT_FOUND", "Checkout not found");
  return { legal_name: s.legal_name, address: `${s.address}, ${s.city}, ${s.province} ${s.postal_code}`, phone: s.phone };
}

export function reviewView(
  c: CheckoutRecord, store: CartStore, seller: CheckoutReview["seller"], quote: QuoteRecord, cart: Pick<CartRecord, "channel" | "cutlery">,
  order: PlacedOrderRef | null, delivery: CheckoutDeliveryView | null = null,
): CheckoutReview {
  return {
    checkout_id: c.id, status: c.status,
    store: { name: store.name, slug: store.slug, pickup_instructions: store.pickupInstructions, timezone: store.timezone },
    seller, cutlery: cart.cutlery, quote: quoteView(quote), expires_at: c.expiresAt.toISOString(), needs_contact: needsContact(c, quote.body.fulfillment === "DELIVERY"), delivery,
    contact: c.contactFirstName && c.contactEmailMasked
      ? { display_name: `${c.contactFirstName} ${c.contactLastInitial ?? ""}`.trim(), email_masked: c.contactEmailMasked }
      : null,
    livemode: c.livemode, order_id: order?.id ?? null, order_code: order?.shortCode ?? null, channel: cart.channel,
    ...(c.status === "ABANDONED" && c.lastPaymentError === "STORE_STOPPED" ? { not_taken: true as const } : {}), // EC-243: set when the hold was refused
  };
}
