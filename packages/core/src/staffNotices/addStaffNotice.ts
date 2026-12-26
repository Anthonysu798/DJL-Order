// The one writer of the console's inbox (09 §17, 0069). The use case that makes an event calls this inside its own
// transaction, so a notice exists exactly when the thing it points to does. A notice is ids and kinds: never a name,
// an address or words somebody typed. This module imports no other module of core, so any of them can call it.
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";

export type StaffNoticeRole = "SUPPORT" | "OPS" | "FINANCE" | "ADMIN";
type ThingKind = "STORE_SUBMITTED" | "EXCEPTION_OPENED" | "CASE_OPENED" | "CASE_REPLIED" | "FEE_PROPOSED";
type SwitchKind = "SWITCH_ON" | "SWITCH_OFF";
type StaffKind = "STAFF_GRANTED" | "STAFF_ROLE_CHANGED" | "STAFF_REVOKED";

/** Who hears about what: the roles that can open the page the notice leads to (09 §1). The database checks the
 *  reader's role against this list (0069), so a role that is not named here never sees the notice. */
export const NOTICE_ROLES: Readonly<Record<ThingKind | SwitchKind | StaffKind, readonly StaffNoticeRole[]>> = {
  STORE_SUBMITTED: ["OPS", "ADMIN"], // the owner's own transaction may write exactly this list (policy own_store_submitted)
  EXCEPTION_OPENED: ["SUPPORT", "OPS", "FINANCE", "ADMIN"],
  CASE_OPENED: ["SUPPORT", "OPS", "ADMIN"],
  CASE_REPLIED: ["SUPPORT", "OPS", "ADMIN"],
  SWITCH_ON: ["OPS", "ADMIN"],
  SWITCH_OFF: ["OPS", "ADMIN"],
  STAFF_GRANTED: ["ADMIN"],
  STAFF_ROLE_CHANGED: ["ADMIN"],
  STAFF_REVOKED: ["ADMIN"],
  FEE_PROPOSED: ["FINANCE", "ADMIN"],
};

export type NewStaffNotice = {
  /** One notice per event, however often the writer runs (an outbox handler may run twice). Letters, digits, `_ . : -`. */
  readonly eventKey: string;
  readonly now: Date;
  /** The member of staff who did it. For them the notice is never unread. */
  readonly actorId?: string;
} & (
  | { readonly kind: ThingKind; readonly targetId: string }
  | { readonly kind: SwitchKind; readonly targetKey: string }
  | { readonly kind: StaffKind; readonly targetId: string; readonly targetKey: StaffNoticeRole }
  /** For one person: the role they now have. */
  | { readonly kind: "ROLE_YOURS"; readonly userId: string; readonly targetKey: StaffNoticeRole }
);

export async function addStaffNotice(tx: PoolClient, n: NewStaffNotice): Promise<void> {
  const one = n.kind === "ROLE_YOURS";
  await tx.query(
    `INSERT INTO staff_notices (id, kind, roles, user_id, target_id, target_key, actor_id, event_key, created_at)
     VALUES ($1, $2, $3::text[], $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING`,
    [uuidv7(n.now.getTime()), n.kind, one ? [] : [...NOTICE_ROLES[n.kind]], one ? n.userId : null, "targetId" in n ? n.targetId : null,
      "targetKey" in n ? n.targetKey : null, n.actorId ?? null, n.eventKey, n.now]);
}
