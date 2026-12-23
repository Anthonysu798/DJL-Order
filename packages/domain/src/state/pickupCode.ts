// Pickup handoff (08 §4.5): staff type the customer's 4-digit code. Five wrong codes lock the order for five minutes
// so the code cannot be guessed at the counter (10,000 codes). The count resets after a lock or a match.
export const PICKUP_MAX_FAILURES = 5;
export const PICKUP_LOCK_MS = 5 * 60_000;

export interface PickupState {
  readonly failures: number;
  readonly lockedUntil: Date | null;
}

export type PickupVerdict =
  | { readonly result: "VERIFIED"; readonly next: PickupState }
  | { readonly result: "WRONG_CODE"; readonly next: PickupState; readonly attemptsLeft: number }
  | { readonly result: "LOCKED"; readonly next: PickupState; readonly lockedUntil: Date };

/** Compares without an early exit, so timing says nothing about how many digits matched. */
export function sameCode(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function verifyPickupCode(expected: string, given: string, state: PickupState, now: Date): PickupVerdict {
  if (state.lockedUntil && state.lockedUntil.getTime() > now.getTime()) {
    return { result: "LOCKED", next: state, lockedUntil: state.lockedUntil };
  }
  if (sameCode(expected, given.trim())) return { result: "VERIFIED", next: { failures: 0, lockedUntil: null } };
  const failures = state.failures + 1;
  if (failures >= PICKUP_MAX_FAILURES) {
    const lockedUntil = new Date(now.getTime() + PICKUP_LOCK_MS);
    return { result: "LOCKED", next: { failures: 0, lockedUntil }, lockedUntil };
  }
  return { result: "WRONG_CODE", next: { failures, lockedUntil: null }, attemptsLeft: PICKUP_MAX_FAILURES - failures };
}
