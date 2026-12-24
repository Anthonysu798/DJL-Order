// Paying from a chat with a saved card (specs/06 §5.9b, 04 §9): when it is allowed, and how one attempt can end.
// Whatever is refused here goes to our payment page instead, so every rule leans towards refusing.
import { defineMachine, type StripePaymentIntentStatus } from "../state/index.ts";
import { localParts } from "../hours/index.ts";

export const SAVED_PAY_MAX_CENTS = 15_000;
export const SAVED_PAY_MAX_PER_DAY = 3;
export const SAVED_PAY_MAX_DECLINES = 3;
/** The whole card, code included, was typed on our page this recently. */
export const SAVED_PAY_CHECK_MS = 30 * 86_400_000;

export type SavedPayRefusal =
  | "NO_CARD" | "NOT_ALLOWED_IN_CHAT" | "CARD_EXPIRED" | "CARD_CHECK_DUE" | "OVER_ORDER_LIMIT" | "DAILY_LIMIT" | "TOO_MANY_DECLINES" | "ADDRESS_NEEDED";

export interface SavedPayFacts {
  readonly now: Date;
  readonly amountCents: number;
  /** Pickup, or a delivery priced to a saved address (a FINAL quote). */
  readonly addressKnown: boolean;
  /** Attempts of the last 24 hours that worked or are still open. */
  readonly paidToday: number;
  readonly declinedToday: number;
  readonly card: { readonly chatAllowed: boolean; readonly expMonth: number; readonly expYear: number; readonly checkedAt: Date } | null;
}

/** Null when the saved card may be used for this order. */
export function savedPayRefusal(f: SavedPayFacts): SavedPayRefusal | null {
  if (!f.card) return "NO_CARD";
  if (!f.card.chatAllowed) return "NOT_ALLOWED_IN_CHAT";
  const today = localParts(f.now, "America/Toronto").date; // YYYY-MM-DD
  if (`${f.card.expYear}-${String(f.card.expMonth).padStart(2, "0")}` < today.slice(0, 7)) return "CARD_EXPIRED";
  if (f.now.getTime() - f.card.checkedAt.getTime() > SAVED_PAY_CHECK_MS) return "CARD_CHECK_DUE";
  if (!Number.isSafeInteger(f.amountCents) || f.amountCents <= 0 || f.amountCents > SAVED_PAY_MAX_CENTS) return "OVER_ORDER_LIMIT";
  if (f.declinedToday >= SAVED_PAY_MAX_DECLINES) return "TOO_MANY_DECLINES";
  if (f.paidToday >= SAVED_PAY_MAX_PER_DAY) return "DAILY_LIMIT";
  return f.addressKnown ? null : "ADDRESS_NEEDED";
}

export type AttemptStatus = "QUEUED" | "SENT" | "AUTHORIZED" | "NEEDS_PAGE" | "DECLINED" | "UNKNOWN";

/** QUEUED → DECLINED: the order could no longer be paid when the worker picked it up, so nothing was sent. */
export const ATTEMPT_MACHINE = defineMachine<AttemptStatus>("saved payment", {
  QUEUED: ["SENT", "DECLINED"],
  SENT: ["AUTHORIZED", "NEEDS_PAGE", "DECLINED", "UNKNOWN"],
  UNKNOWN: ["AUTHORIZED", "NEEDS_PAGE", "DECLINED"],
  AUTHORIZED: [],
  NEEDS_PAGE: [],
  DECLINED: [],
});

/** What the provider's payment state means for the attempt. Only a hold ever becomes an order. */
export function attemptOutcome(status: StripePaymentIntentStatus): Exclude<AttemptStatus, "QUEUED" | "SENT"> {
  if (status === "requires_capture") return "AUTHORIZED";
  if (status === "requires_action" || status === "requires_confirmation") return "NEEDS_PAGE";
  if (status === "requires_payment_method" || status === "canceled") return "DECLINED";
  return "UNKNOWN"; // processing, or a state we never ask for: look again, never charge again
}
