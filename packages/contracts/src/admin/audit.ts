// Audit log viewer (specs/09 §1): every staff change, newest first. ADMIN only; the export is the same rows as CSV.
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";

const word = z.string().trim().max(60).regex(/^[\w.@:*-]*$/);
/** A day (`2026-12-24`, counted in UTC) or an instant with its offset (`2026-12-24T09:00:00-05:00`). */
const DayOrInstant = z.union([z.iso.date(), IsoInstant]);
const DAY_MS = 86_400_000;
const isDay = (v: string) => v.length === 10;

/** The half-open window `[from, before)` a query asks for. A day as `to` includes that whole day; an instant includes itself. */
export function auditWindow(q: { from?: string | undefined; to?: string | undefined }): { from: Date | null; before: Date | null } {
  const from = q.from === undefined ? null : new Date(isDay(q.from) ? `${q.from}T00:00:00Z` : q.from);
  const before = q.to === undefined ? null : isDay(q.to) ? new Date(Date.parse(`${q.to}T00:00:00Z`) + DAY_MS) : new Date(Date.parse(q.to) + 1);
  return { from, before };
}

export const AuditQuery = z.strictObject({
  /** A prefix: "store" finds store.pause and store.approve. */
  action: word.optional(), target: word.optional(), actor: word.optional(),
  before: z.string().regex(/^\d{1,18}$/).optional(),
  /** Rows from this day or instant on. */
  from: DayOrInstant.optional(),
  /** Rows up to and including this day or instant; never earlier than `from`. */
  to: DayOrInstant.optional(),
}).refine((q) => {
  const w = auditWindow(q);
  return !w.from || !w.before || w.from < w.before;
}, { path: ["to"], message: "to is before from" });
export type AuditQuery = z.infer<typeof AuditQuery>;
export const AuditRow = z.strictObject({
  id: z.string(), at: IsoInstant, actor_kind: z.string().max(20), actor: z.string().max(80).nullable(),
  /** The address the change came from, as our edge saw it; null for system rows and rows written before it was kept. */
  actor_ip: z.string().max(45).nullable(),
  action: z.string().max(80), target_kind: z.string().max(40), target_id: z.string().max(80).nullable(),
  reason: z.string().max(1000).nullable(), before: z.string().max(4000).nullable(), after: z.string().max(4000).nullable(), request_id: z.string().max(80),
});
export type AuditRow = z.infer<typeof AuditRow>;
export const AuditPage = z.strictObject({ rows: z.array(AuditRow).max(100), next: z.string().nullable() });
export type AuditPage = z.infer<typeof AuditPage>;
