// Board action bodies (specs/08 §10). Every write carries expected_version; a stale one is 409 ORDER_CHANGED.
import { z } from "zod";
import { Uuid } from "../auth/index.ts";

const Version = z.number().int().min(0);
export const PrepMinutes = z.union([z.literal(10), z.literal(15), z.literal(20), z.literal(30), z.literal(45)]);

export const AcceptOrderBody = z.strictObject({ expected_version: Version, prep_minutes: PrepMinutes });
export const AcceptWithChangesBody = z.strictObject({
  expected_version: Version,
  prep_minutes: PrepMinutes,
  removals: z.array(z.strictObject({ order_item_id: Uuid, quantity: z.number().int().min(1).max(99) })).min(1).max(50),
});
export const RejectReason = z.enum(["TOO_BUSY", "ITEM_UNAVAILABLE", "CLOSING_SOON", "CANT_DELIVER_THERE", "OTHER"]);
export const RejectOrderBody = z.strictObject({ expected_version: Version, reason: RejectReason, detail: z.string().trim().max(200).optional() });
export const StatusStepBody = z.strictObject({ expected_version: Version });
export const AdjustPrepBody = z.strictObject({ expected_version: Version, add_minutes: z.union([z.literal(5), z.literal(10), z.literal(15)]) });
export const VerifyPickupBody = z.strictObject({ code: z.string().trim().regex(/^\d{4}$/) });
export const VerifyPickupResponse = z.strictObject({
  result: z.enum(["VERIFIED", "WRONG_CODE", "LOCKED"]),
  attempts_left: z.number().int().optional(),
  locked_until: z.string().optional(),
});
export const HandoverOverrideBody = z.strictObject({ expected_version: Version, reason: z.string().trim().min(3).max(200) });
export const CancelRequestAnswerBody = z.strictObject({ expected_version: Version, approve: z.boolean() });

/** Preview for "Accept with changes" so the board can show "New total $X" before confirming (08 §4.3). */
export const ChangesPreview = z.strictObject({
  new_total_cents: z.number().int(),
  reduction_cents: z.number().int(),
  allowed: z.boolean(),
});
export type ChangesPreview = z.infer<typeof ChangesPreview>;
export type VerifyPickupResponse = z.infer<typeof VerifyPickupResponse>;
