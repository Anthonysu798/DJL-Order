// Turns a candidate row + schedule into what the customer can do at `at`: pickup/delivery availability and timings.
// Uses the domain cutoff rules (CAT-008) so search never offers a store that would refuse the order.
import { asapCutoff, closingTimeAfter, nextOpening, isOpenAt, localParts, PICKUP_RADIUS_KM, type StoreSchedule } from "@maple/domain";
import type { CandidateRow } from "./candidates.ts";

export interface StoreOffer {
  readonly paused: boolean;
  readonly openNow: boolean;
  readonly closesAtLocal: string | undefined;
  /** EC-004: closed now, but opening within the hour. */
  readonly opensAtLocal: string | undefined;
  readonly pickup: { readonly available: boolean; readonly readyInMin?: number };
  readonly delivery: { readonly available: boolean; readonly etaRange?: [number, number]; readonly feeRange?: [number, number] };
}

export const OPENING_SOON_MS = 60 * 60_000;
const pad = (n: number): string => String(n).padStart(2, "0");

function wall(at: Date, timeZone: string): string {
  const { minutes } = localParts(at, timeZone);
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function storeOffer(row: CandidateRow, schedule: StoreSchedule, at: Date): StoreOffer {
  const paused = row.status === "PAUSED" && (row.paused_until === null || row.paused_until > at);
  const busy = row.busy_extra_minutes > 0 && (row.busy_until === null || row.busy_until > at) ? row.busy_extra_minutes : 0;
  const ready = row.prep_time_minutes + busy;
  const fits = (service: "PICKUP" | "DELIVERY") =>
    asapCutoff({ schedule, instant: at, service, prepMinutes: row.prep_time_minutes, busyExtraMinutes: busy }).ok;
  const pickupOk = !paused && row.accepts_pickup && row.distance_km <= PICKUP_RADIUS_KM && fits("PICKUP");
  const deliveryOk = !paused && row.zone_mode !== null && fits("DELIVERY");
  const openNow = !paused && isOpenAt(schedule, at, "PICKUP");
  const closing = openNow ? closingTimeAfter(schedule, at, "PICKUP") : null;
  const opening = openNow || paused || !row.can_order ? null : nextOpening(schedule, at, row.accepts_pickup ? "PICKUP" : "DELIVERY", 1);
  const soon = opening && opening.getTime() - at.getTime() <= OPENING_SOON_MS ? opening : null;
  let etaRange: [number, number] | undefined;
  let feeRange: [number, number] | undefined;
  if (deliveryOk) {
    // The minutes get_fulfillment_options gives for the same order (estimate.ts): the road comes after the kitchen.
    // Merchant drivers quote their own ETA and fee; platform courier fees come from the delivery quote (M6).
    const own = row.zone_mode === "MERCHANT_DRIVERS" && row.zone_eta_minutes !== null ? ready + row.zone_eta_minutes : null;
    etaRange = own === null ? [ready + 20, ready + 45] : [own, own + 10];
    if (row.zone_mode === "MERCHANT_DRIVERS" && row.zone_fee_cents !== null) feeRange = [Number(row.zone_fee_cents), Number(row.zone_fee_cents)];
  }
  return {
    paused, openNow,
    closesAtLocal: closing ? wall(closing, schedule.timeZone) : undefined,
    opensAtLocal: soon ? wall(soon, schedule.timeZone) : undefined,
    pickup: pickupOk ? { available: true, readyInMin: ready } : { available: false },
    delivery: deliveryOk ? { available: true, etaRange, feeRange } : { available: false },
  };
}
