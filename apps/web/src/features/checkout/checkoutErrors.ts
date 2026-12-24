// Error codes → what the checkout page does and says (07 UX-006 states table, CHK-005/006).
import type { CheckoutReview } from "@maple/contracts";
import type { MessageKey } from "@maple/i18n";

export type LoadProblem = "link-used" | "link-invalid" | "expired" | "closed" | "not-taken" | "offline" | "error";

/** Opening the page. "Used" is said only to someone who holds the right key; an unknown or cookie-less link says nothing more. */
export function loadProblem(code: string, status: number): LoadProblem {
  if (code === "CHECKOUT_EXPIRED") return "expired";
  if (code === "OFFLINE") return "offline";
  if (code === "CHECKOUT_LINK_USED") return "link-used";
  if (code === "NOT_FOUND" || status === 401 || status === 404) return "link-invalid";
  return "error";
}

/** A review we can read but no longer pay: expired, edited (abandoned) or replaced by a newer checkout. */
export function reviewProblem(status: string): LoadProblem | null {
  if (status === "EXPIRED") return "expired";
  if (status === "ABANDONED" || status === "SUPERSEDED") return "closed";
  return null;
}

/** EC-243: the server says so when the restaurant could no longer take an order that was already paid for. An order comes
 *  only from a checkout that awaits its payment, so none will follow; the same words after a reload. */
export function endedProblem(review: Pick<CheckoutReview, "status" | "not_taken">): LoadProblem | null {
  return review.not_taken ? "not-taken" : reviewProblem(review.status);
}

export type PayProblem =
  | { readonly kind: "checkout-expired" }
  | { readonly kind: "link-invalid" }
  | { readonly kind: "quote-expired"; readonly key: MessageKey }
  | { readonly kind: "offline"; readonly key: MessageKey }
  /** Trying again can't help: the Pay button goes away with it. */
  | { readonly kind: "not-selling"; readonly key: MessageKey }
  | { readonly kind: "message"; readonly key: MessageKey; readonly supportCode: boolean };

const WITH_COPY: Readonly<Record<string, MessageKey>> = {
  STORE_PAUSED: "checkout.errors.STORE_PAUSED",
  STORE_CLOSED: "checkout.errors.STORE_CLOSED",
  MERCHANT_PAYMENTS_UNAVAILABLE: "checkout.errors.MERCHANT_PAYMENTS_UNAVAILABLE",
  RATE_LIMITED: "checkout.errors.RATE_LIMITED",
  PAYMENT_MISMATCH: "checkout.errors.PAYMENT_MISMATCH",
  // M7 delivery (05 §3): pickup stays available in every one of these.
  OUT_OF_ZONE: "checkout.errors.OUT_OF_ZONE",
  NO_COURIERS: "checkout.errors.NO_COURIERS",
  ADDRESS_NOT_FOUND: "checkout.errors.ADDRESS_NOT_FOUND",
  ADDRESS_NOT_PRECISE: "checkout.errors.ADDRESS_NOT_PRECISE",
  ADDRESS_REQUIRED: "checkout.errors.ADDRESS_REQUIRED",
  DELIVERY_OPTION_EXPIRED: "checkout.errors.DELIVERY_OPTION_EXPIRED",
};

/** Any write on the page (pay, refresh, tip, contact, abandon) can fail with these. */
export function payProblem(code: string, status: number): PayProblem {
  if (code === "CHECKOUT_EXPIRED") return { kind: "checkout-expired" };
  if (code === "QUOTE_EXPIRED") return { kind: "quote-expired", key: "checkout.errors.QUOTE_EXPIRED" };
  if (code === "QUOTE_MISMATCH") return { kind: "quote-expired", key: "checkout.errors.QUOTE_MISMATCH" }; // EC-251: a credit was used elsewhere, for one
  if (code === "OFFLINE") return { kind: "offline", key: "checkout.offline" };
  if (status === 401 || code === "NOT_FOUND") return { kind: "link-invalid" };
  if (code === "ORDERING_PAUSED") return { kind: "not-selling", key: "checkout.errors.ORDERING_PAUSED" };
  const key = WITH_COPY[code];
  if (key) return { kind: "message", key, supportCode: code === "PAYMENT_MISMATCH" };
  return { kind: "message", key: "checkout.errors.generic", supportCode: true };
}
