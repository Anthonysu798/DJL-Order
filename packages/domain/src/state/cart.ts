// Cart (specs/01 §4.6, specs/03). Any edit bumps `revision`, which invalidates every earlier quote.
import { DomainError } from "../errors.ts";
import { assertTransition, defineMachine, refuseTransition } from "./machine.ts";
import type { CheckoutStatus } from "./checkout.ts";
import type { StripePaymentIntentStatus } from "./payment.ts";

export type CartStatus = "OPEN" | "LOCKED" | "CONVERTED" | "ABANDONED" | "EXPIRED";

export const CART_MACHINE = defineMachine<CartStatus>("cart", {
  OPEN: ["LOCKED", "ABANDONED", "EXPIRED"],
  LOCKED: ["OPEN", "CONVERTED"],
  CONVERTED: [],
  ABANDONED: [],
  EXPIRED: [],
});

export function lockCart(from: CartStatus): CartStatus {
  return assertTransition(CART_MACHINE, from, "LOCKED");
}

export function convertCart(from: CartStatus): CartStatus {
  return assertTransition(CART_MACHINE, from, "CONVERTED");
}

export function closeCart(from: CartStatus, to: "ABANDONED" | "EXPIRED"): CartStatus {
  return assertTransition(CART_MACHINE, from, to);
}

const CHECKOUT_RELEASED: readonly CheckoutStatus[] = ["ABANDONED", "EXPIRED", "SUPERSEDED"];

/**
 * LOCKED → OPEN only when the checkout is over and no money moved: the PaymentIntent (if any) never got past
 * `requires_payment_method`. Otherwise the customer could edit a cart whose old total is being authorized.
 */
export function unlockCart(from: CartStatus, checkout: CheckoutStatus, paymentIntent: StripePaymentIntentStatus | null): CartStatus {
  if (!CHECKOUT_RELEASED.includes(checkout)) refuseTransition("cart", from, "OPEN", `checkout is ${checkout}`);
  if (paymentIntent !== null && paymentIntent !== "requires_payment_method") {
    refuseTransition("cart", from, "OPEN", `payment intent is ${paymentIntent}`);
  }
  return assertTransition(CART_MACHINE, from, "OPEN");
}

/** Edits happen only while OPEN; returns the next revision (quotes for older revisions are void). */
export function nextCartRevision(status: CartStatus, revision: number): number {
  if (status !== "OPEN") {
    throw new DomainError("CART_NOT_EDITABLE", `cart is ${status}; only OPEN carts can change`, { status });
  }
  return revision + 1;
}

export function quoteMatchesCart(quoteRevision: number, cartRevision: number): boolean {
  return quoteRevision === cartRevision;
}
