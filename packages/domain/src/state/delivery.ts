// Delivery attempt (specs/01 §4.5, specs/05). Courier webhooks arrive late and out of order, so stale events are
// ignored instead of rejected: a status applies only if it is later in the canonical order, except terminal failures.
import { assertTransition, defineMachine } from "./machine.ts";

export type DeliveryStatus =
  | "REQUESTED" | "ASSIGNED" | "AT_PICKUP" | "PICKED_UP" | "AT_DROPOFF" | "DELIVERED"
  | "CANCELED" | "FAILED" | "RETURNED" | "UNKNOWN";

const PROGRESS: readonly DeliveryStatus[] = ["REQUESTED", "ASSIGNED", "AT_PICKUP", "PICKED_UP", "AT_DROPOFF", "DELIVERED"];
const FAILURES: readonly DeliveryStatus[] = ["CANCELED", "FAILED"];
export const DELIVERY_TERMINAL: readonly DeliveryStatus[] = ["DELIVERED", "CANCELED", "FAILED", "RETURNED"];

function forwardFrom(s: DeliveryStatus): DeliveryStatus[] {
  return PROGRESS.slice(PROGRESS.indexOf(s) + 1);
}

// RETURNED needs the food in the courier's hands: PICKED_UP, or AT_DROPOFF when the drop-off fails (decision log).
export const DELIVERY_MACHINE = defineMachine<DeliveryStatus>("delivery", {
  REQUESTED: [...forwardFrom("REQUESTED"), ...FAILURES, "UNKNOWN"],
  ASSIGNED: [...forwardFrom("ASSIGNED"), ...FAILURES, "UNKNOWN"],
  AT_PICKUP: [...forwardFrom("AT_PICKUP"), ...FAILURES, "UNKNOWN"],
  PICKED_UP: [...forwardFrom("PICKED_UP"), ...FAILURES, "RETURNED", "UNKNOWN"],
  AT_DROPOFF: [...forwardFrom("AT_DROPOFF"), ...FAILURES, "RETURNED", "UNKNOWN"],
  // UNKNOWN is left by querying the provider; whatever it reports is the truth.
  UNKNOWN: ["REQUESTED", "ASSIGNED", "AT_PICKUP", "PICKED_UP", "AT_DROPOFF", "DELIVERED", "CANCELED", "FAILED", "RETURNED"],
  DELIVERED: [],
  CANCELED: [],
  FAILED: [],
  RETURNED: [],
});

export type DeliveryEventOutcome =
  | { readonly applied: true; readonly status: DeliveryStatus }
  | { readonly applied: false; readonly status: DeliveryStatus; readonly ignored: "STALE" | "DUPLICATE" | "AFTER_TERMINAL" };

/** Applies a provider event. Never throws for ordering problems; returns why an event was ignored (log it). */
export function applyDeliveryEvent(current: DeliveryStatus, incoming: DeliveryStatus): DeliveryEventOutcome {
  if (incoming === current) return { applied: false, status: current, ignored: "DUPLICATE" };
  if (DELIVERY_TERMINAL.includes(current)) return { applied: false, status: current, ignored: "AFTER_TERMINAL" };
  if (DELIVERY_MACHINE.edges[current].includes(incoming)) return { applied: true, status: incoming };
  return { applied: false, status: current, ignored: "STALE" };
}

/** Commands we issue ourselves (cancel, switch provider) must be legal transitions; these do throw. */
export function transitionDelivery(from: DeliveryStatus, to: DeliveryStatus): DeliveryStatus {
  return assertTransition(DELIVERY_MACHINE, from, to);
}

export function isActiveDelivery(status: DeliveryStatus): boolean {
  return !DELIVERY_TERMINAL.includes(status); // invariant 6: at most one active attempt per order
}
