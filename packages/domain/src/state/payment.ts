// Order · payment dimension (specs/01 §4.2, specs/04 §6). Mirrors payments.status.
import { DomainError } from "../errors.ts";
import { assertTransition, defineMachine } from "./machine.ts";

export type PaymentStatus =
  | "AUTHORIZED" | "CAPTURE_PENDING" | "CAPTURED" | "CAPTURE_FAILED" | "VOID_PENDING" | "VOIDED" | "UNKNOWN";

// Capture and void start only from AUTHORIZED. UNKNOWN and CAPTURE_FAILED have no regular exits: they are resolved
// only by reading the PaymentIntent from Stripe (resolvePaymentFromProvider), never by retrying with a new key.
export const PAYMENT_MACHINE = defineMachine<PaymentStatus>("payment", {
  AUTHORIZED: ["CAPTURE_PENDING", "VOID_PENDING", "UNKNOWN"],
  CAPTURE_PENDING: ["CAPTURED", "CAPTURE_FAILED", "UNKNOWN"],
  VOID_PENDING: ["VOIDED", "UNKNOWN"],
  CAPTURED: [],
  CAPTURE_FAILED: [],
  VOIDED: [],
  UNKNOWN: [],
});

export function transitionPayment(from: PaymentStatus, to: PaymentStatus): PaymentStatus {
  return assertTransition(PAYMENT_MACHINE, from, to);
}

/** Invariant 4 (captured ≤ authorized). Partial capture is allowed (accept-with-changes), zero is not. */
export function assertCaptureAmount(authorizedCents: bigint, toCaptureCents: bigint): bigint {
  if (toCaptureCents <= 0n || toCaptureCents > authorizedCents) {
    throw new DomainError("CAPTURE_EXCEEDS_AUTHORIZED", "capture amount must be between 1 cent and the authorized amount",
      { authorized: authorizedCents.toString(), toCapture: toCaptureCents.toString() });
  }
  return toCaptureCents;
}

export type StripePaymentIntentStatus =
  | "requires_payment_method" | "requires_confirmation" | "requires_action" | "processing"
  | "requires_capture" | "succeeded" | "canceled";

export interface ProviderObservation {
  readonly piStatus: StripePaymentIntentStatus;
  readonly accountId: string;
  readonly currency: string;
  readonly amountCents: bigint;
}

export interface ExpectedPayment {
  readonly accountId: string;
  readonly authorizedCents: bigint;
}

export interface Resolution {
  readonly status: PaymentStatus;
  /** Set when what Stripe reports does not match what we expect; a human must look (exception PAYMENT_MISMATCH). */
  readonly exception?: "PAYMENT_MISMATCH";
}

const RESOLVABLE: readonly PaymentStatus[] = ["UNKNOWN", "CAPTURE_PENDING", "VOID_PENDING", "CAPTURE_FAILED"];

/** The only way out of UNKNOWN / CAPTURE_FAILED: the PaymentIntent as Stripe reports it (retrieve or signed webhook). */
export function resolvePaymentFromProvider(current: PaymentStatus, seen: ProviderObservation, expected: ExpectedPayment): Resolution {
  if (!RESOLVABLE.includes(current)) {
    throw new DomainError("INVALID_TRANSITION", `payment: ${current} is not awaiting a provider outcome`, { from: current });
  }
  const matches = seen.accountId === expected.accountId && seen.currency.toLowerCase() === "cad" && seen.amountCents === expected.authorizedCents;
  if (!matches) return { status: "UNKNOWN", exception: "PAYMENT_MISMATCH" };
  switch (seen.piStatus) {
    case "requires_capture": return { status: "AUTHORIZED" };
    case "succeeded": return { status: "CAPTURED" };
    case "canceled": return { status: "VOIDED" };
    case "processing": return { status: current === "CAPTURE_FAILED" ? "UNKNOWN" : current };
    default: return { status: "UNKNOWN", exception: "PAYMENT_MISMATCH" }; // an order's authorization cannot regress
  }
}
