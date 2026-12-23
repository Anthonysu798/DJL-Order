// Drop-off with the restaurant's own driver (05 §5, DLV-017): the customer tells the driver their 4-digit code. Five
// misses close code entry for good on this delivery (no timed unlock as at the counter): the driver then says why
// there is no code, and that delivery is flagged.
import { sameCode } from "./pickupCode.ts";

export const DROPOFF_MAX_FAILURES = 5;

export type DropoffVerdict =
  | { readonly result: "VERIFIED" }
  | { readonly result: "WRONG_CODE"; readonly failures: number; readonly attemptsLeft: number }
  | { readonly result: "LOCKED" };

export function verifyDropoffCode(expected: string, given: string, failures: number): DropoffVerdict {
  if (failures >= DROPOFF_MAX_FAILURES) return { result: "LOCKED" };
  if (sameCode(expected, given.trim())) return { result: "VERIFIED" };
  return { result: "WRONG_CODE", failures: failures + 1, attemptsLeft: DROPOFF_MAX_FAILURES - failures - 1 };
}
