// Was an order late, and what do the times say about why (05 §7.3)? A suggestion for staff, never a verdict: with
// times missing, or with both sides late, the answer is UNKNOWN.
import { MINUTE_MS } from "../clock/index.ts";

export type LateAttribution = "MERCHANT" | "COURIER" | "UNKNOWN";
export interface OrderTimes {
  readonly fulfillment: "PICKUP" | "DELIVERY";
  /** The restaurant drives: whatever went wrong on the road is theirs too. */
  readonly ownDriver: boolean;
  readonly promisedReadyAt: Date | null;
  readonly readyAt: Date | null;
  readonly promisedDropoffAt: Date | null;
  readonly arrivedPickupAt: Date | null;
  readonly pickedUpAt: Date | null;
  readonly deliveredAt: Date | null;
}
export interface Lateness { readonly minutes: number | null; readonly attribution: LateAttribution | null }

const GRACE_MS = 5 * MINUTE_MS;
const COURIER_LATE_MS = 10 * MINUTE_MS;
const SLOW_RIDE = 1.5;

const past = (actual: Date, promised: Date): number => actual.getTime() - promised.getTime();

function deliveryAttribution(t: OrderTimes, promisedReady: Date, promisedDropoff: Date, delivered: Date): LateAttribution {
  if (t.ownDriver) return "MERCHANT";
  if (!t.readyAt || !t.arrivedPickupAt || !t.pickedUpAt) return "UNKNOWN";
  const merchantLate = past(t.readyAt, promisedReady) > GRACE_MS;
  const slowRide = past(delivered, t.pickedUpAt) > SLOW_RIDE * past(promisedDropoff, promisedReady);
  const courierLate = past(t.arrivedPickupAt, promisedReady) > COURIER_LATE_MS || slowRide;
  if (merchantLate === courierLate) return "UNKNOWN";
  return merchantLate ? "MERCHANT" : "COURIER";
}

export function classifyLateness(t: OrderTimes): Lateness {
  const actual = t.fulfillment === "PICKUP" ? t.readyAt : t.deliveredAt;
  const promised = t.fulfillment === "PICKUP" ? t.promisedReadyAt : t.promisedDropoffAt;
  if (!actual || !promised || !t.promisedReadyAt) return { minutes: null, attribution: "UNKNOWN" };
  const lateMs = past(actual, promised);
  if (lateMs <= GRACE_MS) return { minutes: 0, attribution: null };
  const minutes = Math.floor(lateMs / MINUTE_MS);
  return { minutes, attribution: t.fulfillment === "PICKUP" ? "MERCHANT" : deliveryAttribution(t, t.promisedReadyAt, promised, actual) };
}
