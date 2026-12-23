// DELETE /v1/merchant/stores/{id}/invites/{invite_id}: withdraw an open invite. Same role rule as sending it
// (MANAGER+ for STAFF invites, OWNER for MANAGER/OWNER invites). Invites outside this store's scope are 404.
import { AppError } from "@maple/contracts";
import { withActor } from "@maple/db";
import { merchantDbContext, requireRole, type MemberRole, type MerchantActor } from "../access/index.ts";
import { checkStoreGrant, loadTeamScope, requireTeamRole, type TeamDeps } from "./teamScope.ts";

export async function revokeInvite(
  deps: Pick<TeamDeps, "pool" | "clock">, actor: MerchantActor, storeId: string, inviteId: string,
): Promise<{ revoked: true }> {
  requireRole(actor, storeId, "MANAGER");
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const scope = await loadTeamScope(tx, actor, storeId);
    const { rows } = await tx.query<{ role: MemberRole; store_ids: string[] | null }>(
      `SELECT role, store_ids FROM merchant_invites
       WHERE id = $1 AND merchant_id = $2 AND claimed_at IS NULL AND revoked_at IS NULL FOR UPDATE`, [inviteId, scope.merchantId]);
    const invite = rows[0];
    if (!invite || (invite.store_ids !== null && !invite.store_ids.includes(storeId))) throw new AppError("NOT_FOUND", "Invite not found");
    requireTeamRole(scope, invite.role === "STAFF" ? "MANAGER" : "OWNER", "withdraw this invite");
    checkStoreGrant(scope, invite.role, invite.store_ids);
    await tx.query("UPDATE merchant_invites SET revoked_at = $2, email_enc = NULL WHERE id = $1", [inviteId, now]);
    return { revoked: true as const };
  });
}
