// Refunds (specs/01 §4.3, §5 invariants 4–5; specs/04 §7). The order's refund dimension is derived, never set by hand.
import { DomainError } from "../errors.ts";
import { assertTransition, defineMachine } from "./machine.ts";
import type { PaymentStatus } from "./payment.ts";

export type RefundDimension = "NONE" | "PENDING" | "PARTIAL" | "FULL";
export type RefundStatus = "REQUESTED" | "APPROVED" | "SUBMITTED" | "SUCCEEDED" | "FAILED" | "REJECTED" | "UNKNOWN";

export const REFUND_DIMENSION_MACHINE = defineMachine<RefundDimension>("order refund", {
  NONE: ["PENDING"],
  PENDING: ["NONE", "PARTIAL", "FULL"],
  PARTIAL: ["PENDING"],
  FULL: [],
});

// One refund row. UNKNOWN (send timed out) leaves only through a provider read: SUCCEEDED or FAILED (specs/04 §7.2 step 6).
export const REFUND_MACHINE = defineMachine<RefundStatus>("refund", {
  REQUESTED: ["APPROVED", "REJECTED"],
  APPROVED: ["SUBMITTED"],
  SUBMITTED: ["SUCCEEDED", "FAILED", "UNKNOWN"],
  UNKNOWN: ["SUCCEEDED", "FAILED"],
  SUCCEEDED: [],
  FAILED: [],
  REJECTED: [],
});

export function transitionRefund(from: RefundStatus, to: RefundStatus): RefundStatus {
  return assertTransition(REFUND_MACHINE, from, to);
}

export interface RefundLedger {
  readonly capturedCents: bigint;
  /** Sum of SUCCEEDED refunds. */
  readonly refundedCents: bigint;
  /** Sum of reserved refunds not yet final (APPROVED, SUBMITTED, UNKNOWN). */
  readonly pendingCents: bigint;
}

export function deriveRefundDimension(l: RefundLedger): RefundDimension {
  if (l.pendingCents > 0n) return "PENDING";
  if (l.refundedCents === 0n) return "NONE";
  return l.refundedCents >= l.capturedCents ? "FULL" : "PARTIAL";
}

export interface ReserveInput extends RefundLedger {
  readonly paymentStatus: PaymentStatus;
  readonly openDispute: boolean;
  readonly amountCents: bigint;
}

/** Invariant 5: pending + succeeded + new ≤ captured. Call with the payments row locked (specs/04 §7.2 step 3). */
export function reserveRefund(input: ReserveInput): RefundLedger {
  const deny = (code: "REFUND_NOT_ALLOWED" | "REFUND_EXCEEDS_CAPTURED", message: string): never => {
    throw new DomainError(code, message, { amount: input.amountCents.toString() });
  };
  if (input.paymentStatus !== "CAPTURED") deny("REFUND_NOT_ALLOWED", "refund needs a captured payment (void an uncaptured one)");
  if (input.openDispute) deny("REFUND_NOT_ALLOWED", "a disputed payment is never refunded");
  if (input.amountCents <= 0n) deny("REFUND_NOT_ALLOWED", "refund amount must be positive");
  if (input.refundedCents + input.pendingCents + input.amountCents > input.capturedCents) {
    deny("REFUND_EXCEEDS_CAPTURED", "refunds would exceed the captured amount");
  }
  return { capturedCents: input.capturedCents, refundedCents: input.refundedCents, pendingCents: input.pendingCents + input.amountCents };
}

/** Releases a reservation once the refund row is final. */
export function settleRefund(ledger: RefundLedger, amountCents: bigint, outcome: "SUCCEEDED" | "FAILED" | "REJECTED"): RefundLedger {
  if (amountCents <= 0n || amountCents > ledger.pendingCents) throw new Error("settleRefund: amount was not reserved");
  return {
    capturedCents: ledger.capturedCents,
    refundedCents: outcome === "SUCCEEDED" ? ledger.refundedCents + amountCents : ledger.refundedCents,
    pendingCents: ledger.pendingCents - amountCents,
  };
}
