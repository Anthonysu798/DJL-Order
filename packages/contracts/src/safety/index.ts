// Food-safety stops (specs/09 §2, EC-165, EC-243, EC-244). A restaurant or staff start one; two different staff lift it.
// Nothing here carries a customer's name, phone or address: staff open the order to reach them (09 §12).
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";

const Note = z.string().trim().min(10).max(1000);

/** `hours_back`: food ordered in the last so many hours may be affected. The server counts back from its own clock. */
export const StartStopBody = z.strictObject({ note: Note, hours_back: z.number().int().min(1).max(60 * 24) });
export type StartStopBody = z.infer<typeof StartStopBody>;

/** What the restaurant sees: whether it is stopped, and since when. */
export const StoreStop = z.strictObject({ stopped: z.boolean(), since: IsoInstant.nullable() });
export type StoreStop = z.infer<typeof StoreStop>;

export const SafetyIncident = z.strictObject({
  id: Uuid, opened_by: z.enum(["RESTAURANT", "STAFF"]), note: z.string().max(1000), orders_since: IsoInstant, opened_at: IsoInstant,
  /** Orders that may be affected, and how many already have an outcome. */
  affected: z.number().int(), reviewed: z.number().int(),
  /** Orders held back by the stop that still need a decision; the stop can't be lifted before (EC-243). */
  waiting: z.array(z.strictObject({ id: Uuid, short_code: z.string().max(12) })).max(50),
  /** The first person said it is safe; a different person has to close it. */
  cleared: z.strictObject({ by_me: z.boolean(), at: IsoInstant, note: z.string().max(1000) }).nullable(),
});
export type SafetyIncident = z.infer<typeof SafetyIncident>;

export const AffectedOutcome = z.enum(["CONTACTED", "NO_ANSWER", "NOT_AFFECTED"]);
export type AffectedOutcome = z.infer<typeof AffectedOutcome>;
export const AffectedOrder = z.strictObject({
  id: Uuid, short_code: z.string().max(12), status: z.string().max(30), placed_at: IsoInstant,
  /** The customer reported an allergy or a quality problem. */
  reported: z.boolean(), outcome: AffectedOutcome.nullable(), note: z.string().max(500).nullable(),
});
export type AffectedOrder = z.infer<typeof AffectedOrder>;
export const AffectedQuery = z.strictObject({ after: Uuid.optional() });
export const AffectedPage = z.strictObject({ orders: z.array(AffectedOrder).max(50), next: Uuid.nullable() });
export type AffectedPage = z.infer<typeof AffectedPage>;

export const AffectedReviewBody = z.strictObject({ outcome: AffectedOutcome, note: z.string().trim().min(1).max(500).optional() });
export type AffectedReviewBody = z.infer<typeof AffectedReviewBody>;

/** Clear = "it is safe again, and here is why". Close = the second person agrees. */
export const StopAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("clear"), note: Note }),
  z.strictObject({ action: z.literal("close"), reason: z.string().trim().min(10).max(500) }),
]);
export type StopAction = z.infer<typeof StopAction>;
