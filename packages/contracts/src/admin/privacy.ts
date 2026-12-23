// Privacy requests (specs/10 PRIV-004/005, EC-200, EC-202): access and deletion, due within 30 days. ADMIN only.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";

export const PrivacyRequestRow = z.strictObject({
  id: Uuid, kind: z.enum(["ACCESS", "PORTABILITY", "CORRECTION", "DELETION"]), status: z.enum(["RECEIVED", "VERIFIED", "IN_PROGRESS", "COMPLETED", "REJECTED"]),
  email_masked: z.string().max(80).nullable(), created_at: IsoInstant, due_at: IsoInstant, completed_at: IsoInstant.nullable(), overdue: z.boolean(),
  /** Deletion only: why it can't run yet. */
  waiting_for: z.enum(["HAS_ROLE", "ACTIVE_ORDER", "RECENT_ORDER", "UNSETTLED"]).nullable(),
});
export type PrivacyRequestRow = z.infer<typeof PrivacyRequestRow>;
export const PrivacyRequests = z.strictObject({ requests: z.array(PrivacyRequestRow).max(200) });
export type PrivacyRequests = z.infer<typeof PrivacyRequests>;
export const PrivacyRequestBody = z.strictObject({ email: z.email().max(254), reason: z.string().trim().min(10).max(500) });
export type PrivacyRequestBody = z.infer<typeof PrivacyRequestBody>;
export const PrivacyAction = z.strictObject({ action: z.enum(["export", "complete", "reject"]), reason: z.string().trim().min(10).max(500) });
export type PrivacyAction = z.infer<typeof PrivacyAction>;
/** Everything held about the person; the same copy they can download themselves. Never stored, only shown once. */
export const PrivacyExport = z.strictObject({ data: z.record(z.string(), z.unknown()) });
