// Options for Stripe's checkout.confirm(). Never a `returnUrl`: the session already has one (…/c/{id}?paid=1), and
// Stripe.js throws when both are set, so no card could be paid at all (found in the first sandbox run, 2026-12-22).
// https://docs.stripe.com/checkout/elements-with-checkout-sessions-api/changelog (Basil changes)
import type { StripeExpressCheckoutElementConfirmEvent } from "@stripe/stripe-js";

export function confirmArgs(event?: StripeExpressCheckoutElementConfirmEvent) {
  return { redirect: "if_required", ...(event ? { expressCheckoutConfirmEvent: event } : {}) } as const;
}
