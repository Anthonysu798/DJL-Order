// How far along the order is, for the small card beside the conversation: a short label, its colour, and the strip of
// steps. Stages are the server's (`TrackedOrderStatus.stage`); an order that left the line shows no strip.
import type { TrackedOrderStatus } from "@maple/contracts";

type Stage = TrackedOrderStatus["stage"];
type Order = Pick<TrackedOrderStatus, "stage" | "fulfillment">;
export type Segment = "d" | "n" | "";

export interface OrderProgress {
  /** Key under `helpChat.order.stage`. A delivery that is complete reads "Delivered", not "Picked up". */
  readonly label: Stage;
  /** Green while it moves or once it arrived, grey when it was called off, red when the payment needs attention. */
  readonly look: "ok" | "g" | "r";
  /** Done, now, still to come. Null when the order was canceled, refunded or has a payment problem. */
  readonly segments: readonly Segment[] | null;
  /** 1-based, for the words read aloud. */
  readonly step: number;
}

const PICKUP_STEPS = 4; // sent, preparing, ready, picked up
const DELIVERY_STEPS = 5; // sent, preparing, ready, on the way, delivered
const AT: Partial<Record<Stage, number>> = {
  AWAITING_PAYMENT: 0, WAITING_FOR_RESTAURANT: 0, PREPARING: 1, READY_FOR_PICKUP: 2, COURIER_ON_THE_WAY_TO_RESTAURANT: 2, OUT_FOR_DELIVERY: 3,
};
const ARRIVED: readonly Stage[] = ["DELIVERED", "COMPLETED"];

export function orderProgress(order: Order): OrderProgress {
  const delivery = order.fulfillment === "DELIVERY";
  const label: Stage = order.stage === "COMPLETED" && delivery ? "DELIVERED" : order.stage;
  if (order.stage === "CANCELED" || order.stage === "REFUNDED") return { label, look: "g", segments: null, step: 0 };
  if (order.stage === "PAYMENT_ISSUE") return { label, look: "r", segments: null, step: 0 };
  const total = delivery ? DELIVERY_STEPS : PICKUP_STEPS;
  const arrived = ARRIVED.includes(order.stage);
  const at = arrived ? total - 1 : Math.min(AT[order.stage] ?? 0, total - 1);
  const segments = Array.from<unknown, Segment>({ length: total }, (_, i) => (i < at || arrived ? "d" : i === at ? "n" : ""));
  return { label, look: "ok", segments, step: at + 1 };
}
