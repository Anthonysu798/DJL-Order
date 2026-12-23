// The order as a route strip (DESIGN.md signature): pickup Sent → Preparing → Ready → Picked up; delivery Sent →
// Preparing → Ready → On the way → Delivered. Canceled, refunded or payment problems end the line at a red stop.
import type { OrderStatus } from "../../payloads/index.ts";

export type StopKey = "sent" | "preparing" | "ready" | "pickedUp" | "onTheWay" | "delivered";
export type StopState = "done" | "current" | "ahead" | "stopped";

export interface RouteStop {
  readonly key: StopKey;
  readonly state: StopState;
}

const PICKUP: readonly StopKey[] = ["sent", "preparing", "ready", "pickedUp"];
const DELIVERY: readonly StopKey[] = ["sent", "preparing", "ready", "onTheWay", "delivered"];

/** Index of the current stop per stage; -1 = before the line (awaiting payment); null = off the line. */
function position(stage: OrderStatus["stage"], fulfillment: OrderStatus["fulfillment"]): number | null {
  switch (stage) {
    case "AWAITING_PAYMENT": return -1;
    case "WAITING_FOR_RESTAURANT": return 0;
    case "PREPARING": case "COURIER_ON_THE_WAY_TO_RESTAURANT": return 1;
    case "READY_FOR_PICKUP": return 2;
    case "OUT_FOR_DELIVERY": return 3;
    case "DELIVERED": return 4;
    case "COMPLETED": return fulfillment === "PICKUP" ? 3 : 4;
    case "CANCELED": case "REFUNDED": case "PAYMENT_ISSUE": return null;
  }
}

export function routeFor(order: Pick<OrderStatus, "stage" | "fulfillment">): readonly RouteStop[] {
  const keys = order.fulfillment === "PICKUP" ? PICKUP : DELIVERY;
  const at = position(order.stage, order.fulfillment);
  if (at === null) {
    // Off the line: the first stop is where it ended, the rest greys out.
    return keys.map((key, i) => ({ key, state: i === 0 ? "stopped" : "ahead" }));
  }
  const last = keys.length - 1;
  return keys.map((key, i) => ({
    key,
    state: i < at || (i === last && at === last) ? "done" : i === at ? "current" : "ahead",
  }));
}
