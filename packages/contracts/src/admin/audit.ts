// Audit log viewer (specs/09 §1): every staff change, newest first. ADMIN only; the export is the same rows as CSV.
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";

const word = z.string().trim().max(60).regex(/^[\w.@:*-]*$/);
export const AuditQuery = z.strictObject({
  /** A prefix: "store" finds store.pause and store.approve. */
  action: word.optional(), target: word.optional(), actor: word.optional(),
  before: z.string().regex(/^\d{1,18}$/).optional(),
});
export type AuditQuery = z.infer<typeof AuditQuery>;
export const AuditRow = z.strictObject({
  id: z.string(), at: IsoInstant, actor_kind: z.string().max(20), actor: z.string().max(80).nullable(), action: z.string().max(80), target_kind: z.string().max(40), target_id: z.string().max(80).nullable(),
  reason: z.string().max(1000).nullable(), before: z.string().max(4000).nullable(), after: z.string().max(4000).nullable(), request_id: z.string().max(80),
});
export type AuditRow = z.infer<typeof AuditRow>;
export const AuditPage = z.strictObject({ rows: z.array(AuditRow).max(100), next: z.string().nullable() });
export type AuditPage = z.infer<typeof AuditPage>;
