// What one answer of pay_with_saved_method means for the person who tapped Pay (06 §5.9b, 04 §9). The rule behind every
// line: "nothing was charged" is said only when the server said so; anything unclear means the outcome is unknown, and
// then no second way to pay is offered.
import type { ToolOutcome } from "../host/index.ts";
import { isPayAnswer, type PayAnswer } from "../payloads/index.ts";

export type RefusedReason = "expired" | "changed" | "gone" | "store";

export type PayEnd =
  | { readonly kind: "placed"; readonly orderId: string; readonly shortCode: string; readonly charged: PayAnswer["charged"]; readonly totalCents: number }
  /** Nothing is held; the payment link still works for this total. */
  | { readonly kind: "page"; readonly reason: "DECLINED" | "BANK_CHECK" | "NOT_SENT" | "NOT_ALLOWED" }
  /** Refused before anything was sent to the bank. `code` picks the text for a restaurant that can't take the order. */
  | { readonly kind: "refused"; readonly reason: RefusedReason; readonly code: string }
  /** Another payment for this cart is under way, or done. */
  | { readonly kind: "locked" }
  | { readonly kind: "unknown" }
  /** The chat app does not pass tool calls on, so nothing left this card. */
  | { readonly kind: "noTools" };

/** What earlier calls with the same code left behind: nothing, maybe a payment, or a payment the server confirmed. */
export type SentBefore = "nothing" | "maybe" | "sent";

/** "sending": under way. "again": our server could not say. "silent": no word from our server at all. */
export type PayReading = PayEnd | "sending" | "again" | "silent";

const REFUSED: Readonly<Record<string, RefusedReason>> = {
  QUOTE_EXPIRED: "expired", CHECKOUT_EXPIRED: "expired",
  QUOTE_MISMATCH: "changed", REVISION_CONFLICT: "changed", PRICE_JUMP_UNCONFIRMED: "changed", INVALID_TRANSITION: "changed", BELOW_MINIMUM: "changed",
  DELIVERY_OPTION_EXPIRED: "changed", FULFILLMENT_UNAVAILABLE: "changed", OUT_OF_ZONE: "changed", NO_COURIERS: "changed",
  ITEM_UNAVAILABLE: "gone", INVALID_OPTION: "gone", REQUIRED_OPTIONS_MISSING: "gone",
  STORE_CLOSED: "store", STORE_PAUSED: "store", STORE_NOT_ORDERABLE: "store", MERCHANT_PAYMENTS_UNAVAILABLE: "store", ORDERING_PAUSED: "store", CHANNEL_PAUSED: "store",
};
const PAGE = new Set(["REQUIRES_CHECKOUT_PAGE", "ADDRESS_REQUIRED", "VALIDATION_FAILED"]);
/** Checked before the server looks the code up, so they say nothing about a payment sent earlier. */
const BEFORE_LOOKUP = new Set(["CONFIRMATION_REQUIRED", "NOT_FOUND", "ACCOUNT_LINK_REQUIRED", "HOST_CANNOT_CALL"]);
const OUR_TROUBLE = new Set(["RATE_LIMITED", "RETRYABLE", "INTERNAL", "PROVIDER_UNAVAILABLE"]);

function readError(code: string, before: SentBefore): PayReading {
  if (OUR_TROUBLE.has(code)) return "again";
  if (before === "sent") return "silent"; // a payment is under way: no refusal can take that back
  if (code === "CART_LOCKED") return { kind: "locked" };
  if (PAGE.has(code)) return { kind: "page", reason: "NOT_ALLOWED" };
  const reason = Object.hasOwn(REFUSED, code) ? REFUSED[code] : undefined;
  if (reason) return { kind: "refused", reason, code };
  if (before === "maybe" || !BEFORE_LOOKUP.has(code)) return "silent";
  if (code === "HOST_CANNOT_CALL") return { kind: "noTools" };
  return code === "ACCOUNT_LINK_REQUIRED" ? { kind: "page", reason: "NOT_ALLOWED" } : { kind: "refused", reason: "expired", code };
}

export function readPayAnswer(res: ToolOutcome, before: SentBefore): PayReading {
  if (!res.ok) return readError(res.error?.code ?? "UNKNOWN", before);
  if (!isPayAnswer(res.data)) return "silent";
  const a = res.data;
  if (a.state === "SENDING") return "sending";
  if (a.state === "PAY_ON_PAGE") return { kind: "page", reason: a.reason ?? "NOT_SENT" };
  // An order is shown only when there is one.
  return a.order ? { kind: "placed", orderId: a.order.order_id, shortCode: a.order.short_code, charged: a.charged, totalCents: a.total_cents } : "silent";
}
