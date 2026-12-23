// "86" overlay (specs/02 §4, CAT-004, AT-005): PUT /v1/merchant/stores/{id}/availability, STAFF+.
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";
import { StableKey } from "./menuWire.ts";

export const AvailabilityKind = z.enum(["ITEM", "OPTION"]);

export const AvailabilityRequest = z.strictObject({
  kind: AvailabilityKind,
  stable_key: StableKey,
  /**
   * END_OF_DAY = next store-local 04:00 (default in the UI); INDEFINITE = until marked available again;
   * an instant = until then; null = available again now.
   */
  until: z.union([z.literal("END_OF_DAY"), z.literal("INDEFINITE"), IsoInstant]).nullable(),
});

export const AvailabilityEntry = z.strictObject({
  kind: AvailabilityKind,
  stable_key: StableKey,
  /** null = indefinitely. */
  unavailable_until: IsoInstant.nullable(),
  reason: z.literal("SOLD_OUT"),
  set_at: IsoInstant,
});

export const AvailabilityList = z.strictObject({ entries: z.array(AvailabilityEntry).max(2_000) });

/** PUT response: the entry now in force, or null when the key is available again. */
export const AvailabilityResponse = z.strictObject({ entry: AvailabilityEntry.nullable() });

export type AvailabilityRequest = z.infer<typeof AvailabilityRequest>;
export type AvailabilityEntry = z.infer<typeof AvailabilityEntry>;
export type AvailabilityList = z.infer<typeof AvailabilityList>;
export type AvailabilityResponse = z.infer<typeof AvailabilityResponse>;
