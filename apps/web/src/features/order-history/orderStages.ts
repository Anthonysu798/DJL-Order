// Which orders are still on their way and which are finished, from the stage the server's list gives. Nothing is guessed:
// the list has no pickup or delivery mark, no order code and no time of arrival, so none of those is worked out here.
import type { AccountOrders } from "@maple/contracts";

export type HistoryOrder = AccountOrders["orders"][number];
export type OrderStage = HistoryOrder["stage"];
export type LiveStage = "AWAITING_PAYMENT" | "WAITING_FOR_RESTAURANT" | "PREPARING" | "READY_FOR_PICKUP" | "COURIER_ON_THE_WAY_TO_RESTAURANT" | "OUT_FOR_DELIVERY";
export type PastStage = Exclude<OrderStage, LiveStage>;
export type LiveOrder = HistoryOrder & { readonly stage: LiveStage };
export type PastOrder = HistoryOrder & { readonly stage: PastStage };

/** The five steps of the bar on a live card, the same for pickup and delivery (the side rail's ticket counts alike). */
export const STEPS = ["payment", "sent", "preparing", "ready", "done"] as const;
export type Step = (typeof STEPS)[number];

/** The step an order is at. The last step is never "now": an order that is done has left the live cards. */
const AT: Readonly<Record<LiveStage, number>> = {
  AWAITING_PAYMENT: 0, WAITING_FOR_RESTAURANT: 1, PREPARING: 2, COURIER_ON_THE_WAY_TO_RESTAURANT: 2, READY_FOR_PICKUP: 3, OUT_FOR_DELIVERY: 3,
};

export const isLive = (stage: OrderStage): stage is LiveStage => Object.hasOwn(AT, stage);
export const isLiveOrder = (order: HistoryOrder): order is LiveOrder => isLive(order.stage);
export const stepAt = (stage: LiveStage): number => AT[stage];

export interface SplitOrders { readonly live: readonly LiveOrder[]; readonly past: readonly PastOrder[] }

/** Live orders first, finished ones after; each part keeps the server's order (newest first). An order the server sent
 * twice (a page that moved while older ones were asked for) is shown once. */
export function splitOrders(orders: readonly HistoryOrder[]): SplitOrders {
  const seen = new Set<string>();
  const live: LiveOrder[] = [];
  const past: PastOrder[] = [];
  for (const o of orders) {
    if (seen.has(o.order_id)) continue;
    seen.add(o.order_id);
    if (isLiveOrder(o)) live.push(o); else past.push(o as PastOrder);
  }
  return { live, past };
}

export type StepLook = "d" | "n" | "";
/** "d" done, "n" now, "" still to come. */
export function stepLooks(stage: LiveStage): readonly StepLook[] {
  const at = AT[stage];
  return STEPS.map((_, i): StepLook => (i < at ? "d" : i === at ? "n" : ""));
}

/** The look of a finished order's tag: green for one that arrived, grey for one that did not happen, red for one that needs a look. */
export function tagLook(stage: PastStage): "" | "g" | "r" {
  if (stage === "DELIVERED" || stage === "COMPLETED") return "";
  return stage === "PAYMENT_ISSUE" ? "r" : "g";
}

/** A receipt exists once an order went through; for the others the order's own page says what happened. */
export const hasReceipt = (stage: PastStage): boolean => stage === "DELIVERED" || stage === "COMPLETED" || stage === "REFUNDED";

/** The letter on the round plate where a logo would be (the list carries no logo). */
export function initialOf(name: string): string {
  const first = Array.from(name.trim())[0] ?? "";
  return /[\p{L}\p{N}]/u.test(first) ? first.toLocaleUpperCase() : "";
}
