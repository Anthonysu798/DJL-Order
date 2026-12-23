// Last-order cutoff for ASAP orders (specs/02 §3, CAT-008).
import { DomainError } from "../errors.ts";
import { closingTimeAfter, isOpenAt } from "./openness.ts";
import type { ServiceKind, StoreSchedule } from "./schedule.ts";
import { MINUTE } from "./zone.ts";

/** Pickup must be ready this long before close so the customer can still collect it. */
export const PICKUP_CLOSE_BUFFER_MINUTES = 5;

export interface AsapCutoffInput {
  readonly schedule: StoreSchedule;
  readonly instant: Date;
  readonly service: ServiceKind;
  readonly prepMinutes: number;
  readonly busyExtraMinutes: number;
}

export type AsapCutoffResult = { readonly ok: true } | { readonly ok: false; readonly code: "STORE_CLOSED" | "STORE_CLOSING_SOON" };

function assertMinutes(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new DomainError("INVALID_HOURS", `${name} must be a non-negative whole number of minutes.`, { [name]: value });
  }
}

/**
 * Pickup: now + prep + busy ≤ closing − 5 min. Delivery: ready_at (now + prep + busy) ≤ closing; the courier
 * may arrive after close, so delivery ETA is deliberately not added (§3).
 */
export function asapCutoff(input: AsapCutoffInput): AsapCutoffResult {
  const { schedule, instant, service, prepMinutes, busyExtraMinutes } = input;
  assertMinutes("prepMinutes", prepMinutes);
  assertMinutes("busyExtraMinutes", busyExtraMinutes);
  if (!isOpenAt(schedule, instant, service)) return { ok: false, code: "STORE_CLOSED" };
  const closing = closingTimeAfter(schedule, instant, service);
  if (closing === null) return { ok: true }; // open for the whole look-ahead horizon
  const readyAt = instant.getTime() + (prepMinutes + busyExtraMinutes) * MINUTE;
  const buffer = service === "PICKUP" ? PICKUP_CLOSE_BUFFER_MINUTES * MINUTE : 0;
  return readyAt <= closing.getTime() - buffer ? { ok: true } : { ok: false, code: "STORE_CLOSING_SOON" };
}
