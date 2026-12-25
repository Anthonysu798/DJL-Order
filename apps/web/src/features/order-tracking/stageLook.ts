// How a stage is drawn on the order page: the words in the small status pill, its colour, the picture beside the
// headline, and what each stop of the step list looks like. Pure, so it is tested without a page.
import { isEndedStage, type HeadlineKey, type Stage, type StopKey, type TrackedOrder, type TrackingView } from "./trackingModel.ts";

/** `noCourier` and `driverReady` are not stages: nobody could be found, or the restaurant's own driver is about to leave. */
export type PillKey = HeadlineKey | "noCourier" | "driverReady";
/** live: still moving (the dot pulses). ok: ready or done. bad: it ended early. idle: waiting for the customer. */
export type PillTone = "live" | "ok" | "bad" | "idle";
export type ArtKey = "ticket" | "cooking" | "bag" | "scooter" | "handoff";

export interface StageLook { readonly pill: PillKey; readonly tone: PillTone; readonly art: ArtKey | null }

const ART: Record<Stage, ArtKey | null> = {
  AWAITING_PAYMENT: "ticket", WAITING_FOR_RESTAURANT: "ticket", PREPARING: "cooking", READY_FOR_PICKUP: "bag",
  COURIER_ON_THE_WAY_TO_RESTAURANT: "bag", OUT_FOR_DELIVERY: "scooter", DELIVERED: "handoff", COMPLETED: "handoff",
  // Nothing to celebrate: no picture.
  CANCELED: null, REFUNDED: null, PAYMENT_ISSUE: null,
};

export function stageLook(order: Pick<TrackedOrder, "stage" | "no_courier">, view: Pick<TrackingView, "headline" | "ended" | "ownDriver">): StageLook {
  if (order.no_courier) return { pill: "noCourier", tone: "idle", art: null };
  if (view.ended) return { pill: view.headline, tone: "bad", art: null };
  // Never "courier" for an order the restaurant brings itself (05 §5).
  const pill = view.ownDriver && order.stage === "COURIER_ON_THE_WAY_TO_RESTAURANT" ? "driverReady" : view.headline;
  const tone = order.stage === "READY_FOR_PICKUP" || isEndedStage(order.stage) ? "ok" : "live";
  return { pill, tone, art: ART[order.stage] };
}

/** done: behind us. now: where the order is. next: the stretch it is moving along. end: where it stopped early. */
export type StepState = "done" | "now" | "next" | "todo" | "end";

/** One state per stop. An order that arrived has every stop done; one that ended early stops in red where it was. */
export function stepStates(stops: readonly StopKey[], current: StopKey, ended: boolean, arrived: boolean): readonly StepState[] {
  const at = Math.max(0, stops.indexOf(current));
  return stops.map((_, i) => {
    if (arrived && !ended) return "done";
    if (i < at) return "done";
    if (i === at) return ended ? "end" : "now";
    return i === at + 1 && !ended ? "next" : "todo";
  });
}
