// Order · POS dimension (specs/01 §4.4, specs/02). DIRECT stores stay NOT_REQUIRED for the whole order.
import { assertTransition, defineMachine } from "./machine.ts";

export type PosStatus = "NOT_REQUIRED" | "PENDING" | "SUBMITTED" | "CONFIRMED" | "UNKNOWN" | "FAILED";

export const POS_MACHINE = defineMachine<PosStatus>("pos", {
  NOT_REQUIRED: [],
  PENDING: ["SUBMITTED", "UNKNOWN", "FAILED"],
  // The till can still say no after it has the ticket (Deliverect: failed, denied or canceled there).
  SUBMITTED: ["CONFIRMED", "FAILED"],
  // Never re-submit while UNKNOWN: lookupOrder(effectKey) decides (found → SUBMITTED, proven absent → FAILED).
  UNKNOWN: ["SUBMITTED", "FAILED"],
  CONFIRMED: ["FAILED"],
  FAILED: [],
});

export interface PosTransition {
  readonly status: PosStatus;
  /** FAILED opens an exception and tells the merchant to accept on the tablet instead. */
  readonly effects: readonly ("OPEN_EXCEPTION" | "ALERT_MERCHANT")[];
}

export function transitionPos(from: PosStatus, to: PosStatus): PosTransition {
  assertTransition(POS_MACHINE, from, to);
  return { status: to, effects: to === "FAILED" ? ["OPEN_EXCEPTION", "ALERT_MERCHANT"] : [] };
}

/** Only a PENDING order may be sent to the POS. UNKNOWN must be looked up first (no duplicate kitchen tickets). */
export function maySubmitToPos(status: PosStatus): boolean {
  return status === "PENDING";
}
