// ADM-011: a fee change that costs someone more than today needs 14 days' notice to restaurants. Cheaper or free may start at once.
import { HOUR_MS } from "../clock/index.ts";
import { DomainError } from "../errors.ts";

export interface FeeTerms { readonly payer: "CUSTOMER" | "MERCHANT" | "NONE"; readonly amountCents: bigint }
export const FEE_NOTICE_MS = 14 * 24 * HOUR_MS;

/** `current` null = nothing in force, which can only be compared with "free". */
export function feeChangeNeedsNotice(current: FeeTerms | null, next: FeeTerms): boolean {
  if (next.payer === "NONE") return false;
  if (!current || next.amountCents > current.amountCents) return true;
  return next.payer === "MERCHANT" && current.payer !== "MERCHANT";
}

/** Throws unless the restaurants were told at least 14 days before the change starts. */
export function assertFeeNotice(needed: boolean, notifiedAt: Date | null, effectiveFrom: Date): void {
  if (needed && (!notifiedAt || effectiveFrom.getTime() - notifiedAt.getTime() < FEE_NOTICE_MS)) {
    throw new DomainError("INVALID_TRANSITION", "Merchants must be notified at least 14 days before", { reason: "NOTICE_REQUIRED" });
  }
}
