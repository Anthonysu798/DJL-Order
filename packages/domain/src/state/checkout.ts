// Checkout (specs/01 §4.7, specs/03, specs/04 §5). COMPLETED only on a matching Stripe authorization (invariant 3).
import { DomainError } from "../errors.ts";
import { assertTransition, defineMachine, refuseTransition } from "./machine.ts";

export type CheckoutStatus = "OPEN" | "AWAITING_PAYMENT" | "COMPLETED" | "EXPIRED" | "ABANDONED" | "SUPERSEDED";

export const CHECKOUT_MACHINE = defineMachine<CheckoutStatus>("checkout", {
  OPEN: ["AWAITING_PAYMENT", "EXPIRED", "ABANDONED", "SUPERSEDED"],
  AWAITING_PAYMENT: ["COMPLETED", "EXPIRED", "ABANDONED", "SUPERSEDED"],
  COMPLETED: [],
  EXPIRED: [],
  ABANDONED: [],
  SUPERSEDED: [],
});

export function startPayment(from: CheckoutStatus): CheckoutStatus {
  return assertTransition(CHECKOUT_MACHINE, from, "AWAITING_PAYMENT");
}

export function endCheckout(from: CheckoutStatus, to: "EXPIRED" | "ABANDONED"): CheckoutStatus {
  return assertTransition(CHECKOUT_MACHINE, from, to);
}

/** A new quote replaces this checkout. With a live Stripe session, that session must be expired first (no double pay). */
export function supersedeCheckout(from: CheckoutStatus, stripeSessionExpired: boolean): CheckoutStatus {
  if (from === "AWAITING_PAYMENT" && !stripeSessionExpired) {
    refuseTransition("checkout", from, "SUPERSEDED", "expire the Stripe session first");
  }
  return assertTransition(CHECKOUT_MACHINE, from, "SUPERSEDED");
}

export interface AuthorizationSeen {
  readonly piStatus: string;
  readonly amountCents: bigint;
  readonly currency: string;
  readonly accountId: string;
}

export interface CheckoutExpectation {
  readonly quoteTotalCents: bigint;
  readonly storeAccountId: string;
}

/**
 * Invariant 3: an order exists only after Stripe confirms an authorization (`requires_capture`) for exactly the
 * quote total, in CAD, on the store's connected account. Input comes from a verified webhook or a Stripe read.
 */
export function completeCheckout(from: CheckoutStatus, seen: AuthorizationSeen, expected: CheckoutExpectation): CheckoutStatus {
  const problems: string[] = [];
  if (seen.piStatus !== "requires_capture") problems.push(`payment intent is ${seen.piStatus}`);
  if (seen.amountCents !== expected.quoteTotalCents) problems.push("amount differs from the quote");
  if (seen.currency.toLowerCase() !== "cad") problems.push("currency is not CAD");
  if (seen.accountId !== expected.storeAccountId) problems.push("wrong connected account");
  if (problems.length > 0) {
    throw new DomainError("AUTHORIZATION_MISMATCH", `checkout cannot complete: ${problems.join("; ")}`, { problems });
  }
  return assertTransition(CHECKOUT_MACHINE, from, "COMPLETED");
}
