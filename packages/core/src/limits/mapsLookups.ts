// Paid address lookups across every server together: a cap per minute against bursts, and one per day against a script that
// types new places all day. Search and street addresses have separate caps, so used-up search can't stop deliveries.
// Over the cap, search still answers from our own small table.
import type { Pool } from "pg";
import { hitSharedLimit, type SharedLimit } from "./sharedRateLimit.ts";

export type MapsLookupUse = "search" | "address";
const PER_MINUTE: SharedLimit = { name: "maps.minute", max: 300, windowMs: 60_000 };
const PER_DAY: SharedLimit = { name: "maps.day", max: 10_000, windowMs: 24 * 60 * 60_000 };

/** Counts one lookup. False = over a cap, so don't make it. */
export async function mapsLookupAllowed(pool: Pool, use: MapsLookupUse): Promise<boolean> {
  return (await hitSharedLimit({ pool }, PER_MINUTE, use)) === null && (await hitSharedLimit({ pool }, PER_DAY, use)) === null;
}
