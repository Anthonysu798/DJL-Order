// What the person picked, turned into the body the server prices (specs/08 §9, 09 §5). No sums here: every amount shown
// comes back from the server. A typed amount becomes cents by moving digits, never through a float.
import type { OrderRefunds, RefundWantBody } from "@maple/contracts";

export type RefundMode = "items" | "amount";
export interface RefundPick { readonly mode: RefundMode; readonly quantities: Readonly<Record<string, number>>; readonly amount: string }
export const NOTHING_PICKED: RefundPick = { mode: "items", quantities: {}, amount: "" };

/** "12.5", "12,50" or "$12.50" → 1250. Null when it isn't an amount of money. */
export function centsFrom(text: string): number | null {
  const m = /^\$?\s*(\d{1,6})(?:[.,](\d{1,2}))?\s*\$?$/.exec(text.trim());
  if (!m?.[1]) return null;
  const cents = Number.parseInt(m[1] + (m[2] ?? "").padEnd(2, "0"), 10);
  return cents > 0 ? cents : null;
}

/** Null while there is nothing valid to ask the server about. */
export function wantFrom(pick: RefundPick, order: Pick<OrderRefunds, "items" | "left_cents">): RefundWantBody | null {
  if (pick.mode === "amount") {
    const cents = centsFrom(pick.amount);
    return cents !== null && cents <= order.left_cents ? { amount_cents: cents } : null;
  }
  const lines = order.items
    .map((i) => ({ order_item_id: i.order_item_id, quantity: Math.min(pick.quantities[i.order_item_id] ?? 0, i.quantity_left) }))
    .filter((l) => l.quantity > 0);
  return lines.length > 0 ? { lines } : null;
}

export const amountIsWrong = (pick: RefundPick, order: Pick<OrderRefunds, "items" | "left_cents">): boolean =>
  pick.mode === "amount" && pick.amount.trim() !== "" && wantFrom(pick, order) === null;

export const REFUND_REASONS = ["MISSING_ITEM", "WRONG_ITEM", "QUALITY", "LATE", "NOT_DELIVERED", "DUPLICATE", "GOODWILL", "OTHER"] as const;
export type RefundReasonChoice = (typeof REFUND_REASONS)[number];
export const REFUND_FAULTS = ["RESTAURANT", "COURIER", "PLATFORM", "CUSTOMER"] as const;
export type RefundFaultChoice = (typeof REFUND_FAULTS)[number];
