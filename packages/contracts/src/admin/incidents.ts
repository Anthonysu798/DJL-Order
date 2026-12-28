// The privacy-incident register (10 §5, PIPEDA: kept 24 months). What happened, whether people may be harmed, and who was told when.
import { z } from "zod";
import { IsoInstant, LongStaffNote, StaffNote, Uuid } from "../auth/index.ts";

export const IncidentSeverity = z.enum(["SEV1", "SEV2", "SEV3"]);
export const IncidentRow = z.strictObject({
  id: Uuid, detected_at: IsoInstant, severity: IncidentSeverity, description: z.string().max(1000), personal_info_involved: z.boolean(),
  /** A real risk of significant harm. null: nobody has judged it yet. */ harm: z.boolean().nullable(),
  affected_count: z.number().int().min(0).nullable(), regulator_told_at: IsoInstant.nullable(), people_told_at: IsoInstant.nullable(), closed_at: IsoInstant.nullable(),
  /** The law wants the record at least until then. */ keep_until: IsoInstant,
});
export type IncidentRow = z.infer<typeof IncidentRow>;
export const Incidents = z.strictObject({ incidents: z.array(IncidentRow).max(200) });
export type Incidents = z.infer<typeof Incidents>;
export const IncidentBody = z.strictObject({
  detected_at: IsoInstant, severity: IncidentSeverity, personal_info_involved: z.boolean(), affected_count: z.number().int().min(0).max(10_000_000).nullable(),
  /** No names, emails or other details of the people affected. */ description: LongStaffNote,
});
export type IncidentBody = z.infer<typeof IncidentBody>;
export const IncidentAction = z.strictObject({ action: z.enum(["harm_yes", "harm_no", "regulator_told", "people_told", "close"]), reason: StaffNote });
export type IncidentAction = z.infer<typeof IncidentAction>;
