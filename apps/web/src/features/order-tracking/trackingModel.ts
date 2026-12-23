// What the tracking page shows for a `TrackedOrderStatus` (07 UX-007, 05 §9.1), as pure functions: the route strip
// position, which copy to use, what the card hold means right now, and when to stop polling. The page never
// computes money; it only picks words around the server's `total_cents` and `charged` fields.
import type { CancelOrderOutput, TrackedOrderStatus } from "@maple/contracts";

export type TrackedOrder = TrackedOrderStatus;
export type Stage = TrackedOrder["stage"];
export type CancelResult = Pick<CancelOrderOutput, "result" | "stage">;

/** 05 §9.1: fallback polling every 15 s while the order can still change. */
export const POLL_MS = 15_000;

/** Stages after which nothing about the order itself changes. */
const ENDED_STAGES: readonly Stage[] = ["DELIVERED", "COMPLETED", "CANCELED", "REFUNDED"];

export const PICKUP_STOPS = ["new", "preparing", "ready", "pickedUp"] as const;
export const DELIVERY_STOPS = ["new", "preparing", "ready", "onTheWay", "delivered"] as const;
export type StopKey = (typeof PICKUP_STOPS)[number] | (typeof DELIVERY_STOPS)[number];

const STOP_OF: Record<Stage, StopKey> = {
  AWAITING_PAYMENT: "new", WAITING_FOR_RESTAURANT: "new", PREPARING: "preparing", READY_FOR_PICKUP: "ready",
  COURIER_ON_THE_WAY_TO_RESTAURANT: "ready", OUT_FOR_DELIVERY: "onTheWay", DELIVERED: "delivered", COMPLETED: "pickedUp",
  // Off-line stages: where the red end stop sits. Money never captured ⇒ it ended before the restaurant accepted.
  CANCELED: "new", REFUNDED: "preparing", PAYMENT_ISSUE: "preparing",
};

export type PaymentKey = "hold" | "holdReleasing" | "notCharged" | "notChargedEnded" | "charged" | "refundComing" | "partiallyRefunded" | "refunded";
export type HeadlineKey = Stage | "COMPLETED_DELIVERY";

export interface TrackingView {
  readonly line: "pickup" | "delivery";
  readonly stops: readonly StopKey[];
  readonly current: StopKey;
  /** Set when the order left the line; the label key for the red end stop. */
  readonly ended: "CANCELED" | "REFUNDED" | "PAYMENT_ISSUE" | null;
  readonly headline: HeadlineKey;
  readonly payment: PaymentKey;
  readonly showPickupCode: boolean;
  /** The code the customer gives the restaurant's own driver at the door (DLV-017). */
  readonly showDropoffCode: boolean;
  /** Brought by the restaurant's own driver: "a courier is on the way" would be wrong. */
  readonly ownDriver: boolean;
  readonly canCancel: boolean;
  readonly final: boolean;
}

const awaitingRefund = (order: Pick<TrackedOrder, "stage" | "charged">): boolean =>
  order.stage === "CANCELED" && (order.charged === "CHARGED" || order.charged === "PARTIALLY_REFUNDED");

export function isEndedStage(stage: Stage): boolean {
  return ENDED_STAGES.includes(stage);
}

/**
 * Polling stops once the order is final. A canceled order keeps polling while money is still moving: the card hold
 * being released, or the refund of a charged order, which is sent just after the cancellation.
 */
export function isFinal(order: Pick<TrackedOrder, "stage" | "charged">): boolean {
  return isEndedStage(order.stage) && order.charged !== "AUTHORIZED_HOLD" && !awaitingRefund(order);
}

/** ms until the next poll, or null for "do not poll" (final order, or the tab is hidden: resume on focus). */
export function nextPollDelay(order: Pick<TrackedOrder, "stage" | "charged"> | null, hidden: boolean): number | null {
  if (hidden) return null;
  if (order && isFinal(order)) return null;
  return POLL_MS;
}

export function paymentKey(order: Pick<TrackedOrder, "stage" | "charged">): PaymentKey {
  const ended = isEndedStage(order.stage);
  if (awaitingRefund(order)) return "refundComing";
  switch (order.charged) {
    case "AUTHORIZED_HOLD": return ended ? "holdReleasing" : "hold";
    case "NOT_CHARGED": return ended ? "notChargedEnded" : "notCharged";
    case "CHARGED": return "charged";
    case "PARTIALLY_REFUNDED": return "partiallyRefunded";
    case "REFUNDED": return "refunded";
  }
}

export function trackingView(order: TrackedOrder): TrackingView {
  const pickup = order.fulfillment === "PICKUP";
  const stops = pickup ? PICKUP_STOPS : DELIVERY_STOPS;
  // Drawn as a red end stop on the route ("nothing disappears, it cancels", docs/DESIGN.md).
  const ended = order.stage === "CANCELED" || order.stage === "REFUNDED" || order.stage === "PAYMENT_ISSUE" ? order.stage : null;
  let current = STOP_OF[order.stage];
  if (order.stage === "COMPLETED" && !pickup) current = "delivered";
  if (awaitingRefund(order)) current = "preparing";
  return {
    line: pickup ? "pickup" : "delivery",
    stops,
    current,
    ended,
    headline: order.stage === "COMPLETED" && !pickup ? "COMPLETED_DELIVERY" : order.stage,
    payment: paymentKey(order),
    showPickupCode: pickup && Boolean(order.pickup_code) && !isEndedStage(order.stage),
    showDropoffCode: !pickup && Boolean(order.dropoff_code) && !isEndedStage(order.stage),
    ownDriver: !pickup && order.delivered_by === "RESTAURANT",
    canCancel: order.can_cancel && !isEndedStage(order.stage),
    final: isFinal(order),
  };
}
