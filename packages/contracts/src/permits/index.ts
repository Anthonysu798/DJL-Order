// Permits (specs/05 §5, 09 §2, EC-245): a food licence for every store, insurance for its own drivers. The owner hands one
// in, staff check it. It is good through its last day in the store's own time zone.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";

export const PermitKind = z.enum(["FOOD_PREMISES", "DRIVER_INSURANCE"]);
export type PermitKind = z.infer<typeof PermitKind>;

export const StorePermit = z.strictObject({
  id: Uuid, kind: PermitKind, number: z.string().max(60), issuer: z.string().max(120), expires_on: z.iso.date(),
  /** Its last day has passed. */
  ended: z.boolean(), submitted_at: IsoInstant, note: z.string().max(500).nullable(),
});
export type StorePermit = z.infer<typeof StorePermit>;

/** `current` is the checked one, `waiting` is with us, `refused` is the last answer when nothing newer was handed in. */
export const PermitSlot = z.strictObject({ current: StorePermit.nullable(), waiting: StorePermit.nullable(), refused: StorePermit.nullable() });
export type PermitSlot = z.infer<typeof PermitSlot>;
export const StorePermits = z.strictObject({
  FOOD_PREMISES: PermitSlot, DRIVER_INSURANCE: PermitSlot,
  /** The store delivers with its own drivers, which needs insurance. */
  needs_insurance: z.boolean(),
});
export type StorePermits = z.infer<typeof StorePermits>;

export const HandInPermitBody = z.strictObject({
  kind: PermitKind, number: z.string().trim().max(60).regex(/^[\p{L}\p{N}][\p{L}\p{N} ./#-]*$/u), issuer: z.string().trim().min(2).max(120), expires_on: z.iso.date(),
});
export type HandInPermitBody = z.infer<typeof HandInPermitBody>;

/** Staff's answer. The note of a refusal is shown to the owner, so it is plain text without links. */
export const PermitReviewBody = z.strictObject({
  action: z.enum(["verify", "reject"]), note: z.string().trim().min(10).max(500).refine((v) => !/https?:|www\./i.test(v), "no links"),
});
export type PermitReviewBody = z.infer<typeof PermitReviewBody>;
