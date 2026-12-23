// item_availability rows ↔ wire entries (specs/02 §4).
import type { AvailabilityEntry } from "@maple/contracts";

export interface AvailabilityDbRow {
  kind: "ITEM" | "OPTION";
  stable_key: string;
  unavailable_until: Date | null;
  set_at: Date;
}

export const AVAILABILITY_COLUMNS = "kind, stable_key, unavailable_until, set_at";

export function entryToWire(r: AvailabilityDbRow): AvailabilityEntry {
  return {
    kind: r.kind, stable_key: r.stable_key, reason: "SOLD_OUT",
    unavailable_until: r.unavailable_until ? r.unavailable_until.toISOString() : null, set_at: r.set_at.toISOString(),
  };
}
