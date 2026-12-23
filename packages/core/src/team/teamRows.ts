// Reads for the team screen: members via the 0014 team_members() function (co-members' users rows are private under
// RLS), open invites straight from merchant_invites. Both filtered to the people whose access covers the store.
import type { PendingInvite, TeamMemberWire } from "@maple/contracts";
import type { PoolClient } from "pg";
import type { MemberRole } from "../access/index.ts";

interface MemberRow {
  user_id: string; display_name: string | null; email_masked: string; role: MemberRole; store_ids: string[] | null;
  joined_at: Date; last_active_at: Date | null;
}
interface InviteRow { id: string; email_masked: string; role: MemberRole; store_ids: string[] | null; created_at: Date; expires_at: Date }

const covers = (storeIds: readonly string[] | null, storeId: string): boolean => storeIds === null || storeIds.includes(storeId);

export async function readMembers(tx: PoolClient, merchantId: string, storeId: string): Promise<TeamMemberWire[]> {
  const { rows } = await tx.query<MemberRow>("SELECT * FROM team_members($1)", [merchantId]);
  return rows.filter((m) => covers(m.store_ids, storeId)).map((m) => ({
    user_id: m.user_id, display_name: m.display_name, email_masked: m.email_masked, role: m.role, store_ids: m.store_ids,
    joined_at: m.joined_at.toISOString(), last_active_at: m.last_active_at?.toISOString() ?? null,
  }));
}

export const inviteWire = (i: InviteRow): PendingInvite => ({
  id: i.id, email_masked: i.email_masked, role: i.role, store_ids: i.store_ids,
  invited_at: i.created_at.toISOString(), expires_at: i.expires_at.toISOString(),
});

export const INVITE_COLUMNS = "id, email_masked, role, store_ids, created_at, expires_at";

export async function readOpenInvites(tx: PoolClient, merchantId: string, storeId: string, now: Date): Promise<PendingInvite[]> {
  const { rows } = await tx.query<InviteRow>(
    `SELECT ${INVITE_COLUMNS} FROM merchant_invites
     WHERE merchant_id = $1 AND claimed_at IS NULL AND revoked_at IS NULL AND expires_at > $2 ORDER BY created_at, id`, [merchantId, now]);
  return rows.filter((i) => covers(i.store_ids, storeId)).map(inviteWire);
}

export type { InviteRow };

/** "owner@chatime.test" → "o•••@chatime.test"; same rule as the SQL mask_email() in 0014. */
export function maskEmail(normalized: string): string {
  const at = normalized.indexOf("@");
  return at < 1 ? "•••" : `${normalized.slice(0, 1)}•••@${normalized.slice(at + 1)}`;
}
