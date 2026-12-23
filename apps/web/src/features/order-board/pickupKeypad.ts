// Pickup-code keypad state (specs/08 §4.5, MRC-011): four digits, then the server says VERIFIED, WRONG_CODE (with
// tries left) or LOCKED (until a time). The code is never kept after a check: a wrong one is cleared at once.
import type { VerifyPickupResponse } from "@maple/contracts";

export const CODE_LENGTH = 4;

export type KeypadPhase = "entry" | "checking" | "wrong" | "locked" | "verified";

export interface KeypadState {
  readonly digits: string;
  readonly phase: KeypadPhase;
  readonly attemptsLeft: number | null;
  readonly lockedUntil: string | null;
}

export type KeypadEvent =
  | { readonly type: "digit"; readonly digit: string }
  | { readonly type: "back" }
  | { readonly type: "clear" }
  | { readonly type: "submit" }
  | { readonly type: "result"; readonly result: VerifyPickupResponse }
  | { readonly type: "failed" }
  | { readonly type: "unlock" };

export const KEYPAD_START: KeypadState = { digits: "", phase: "entry", attemptsLeft: null, lockedUntil: null };

const canType = (s: KeypadState) => s.phase === "entry" || s.phase === "wrong";

export function keypadReducer(s: KeypadState, e: KeypadEvent): KeypadState {
  switch (e.type) {
    case "digit":
      if (!canType(s) || !/^\d$/.test(e.digit) || s.digits.length >= CODE_LENGTH) return s;
      return { ...s, phase: "entry", digits: s.digits + e.digit };
    case "back":
      return canType(s) ? { ...s, digits: s.digits.slice(0, -1) } : s;
    case "clear":
      return canType(s) ? { ...s, digits: "" } : s;
    case "submit":
      return canType(s) && s.digits.length === CODE_LENGTH ? { ...s, phase: "checking" } : s;
    case "result":
      if (e.result.result === "VERIFIED") return { ...s, digits: "", phase: "verified" };
      if (e.result.result === "LOCKED") return { digits: "", phase: "locked", attemptsLeft: 0, lockedUntil: e.result.locked_until ?? null };
      return { digits: "", phase: "wrong", attemptsLeft: e.result.attempts_left ?? null, lockedUntil: null };
    case "failed":
      // Network or server trouble: keep the digits so staff can press Check again (nothing was decided).
      return s.phase === "checking" ? { ...s, phase: "entry" } : s;
    case "unlock":
      return s.phase === "locked" ? KEYPAD_START : s;
  }
}

/** True once the lock time has passed, so the dialog can offer "Try again". A lock without a time stays locked. */
export function lockExpired(s: KeypadState, nowMs: number): boolean {
  return s.phase === "locked" && s.lockedUntil !== null && Date.parse(s.lockedUntil) <= nowMs;
}
