// PATCH /v1/merchant/stores/{id}/members/{user_id} (OWNER only, 08 §2): change role and store scope.
// Demoting the last active OWNER is refused, as is removal.
import type { ChangeRoleRequest, TeamMemberWire } from "@maple/contracts";
import { AppError } from "@maple/contracts";
import { withActor } from "@maple/db";
import { merchantDbContext, requireRecentAuth, requireRole, type MerchantActor } from "../access/index.ts";
import { assertAnotherOwner, lockTargetMember } from "./memberGuards.ts";
import { readMembers } from "./teamRows.ts";
import { checkStoreGrant, loadTeamScope, requireTeamRole, type TeamDeps } from "./teamScope.ts";

export async function changeMemberRole(
  deps: Pick<TeamDeps, "pool" | "clock">, actor: MerchantActor, storeId: string, userId: string, input: ChangeRoleRequest, recentAuthAt: Date | null,
): Promise<TeamMemberWire> {
  requireRole(actor, storeId, "OWNER");
  requireRecentAuth(recentAuthAt, deps.clock.now());
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const scope = await loadTeamScope(tx, actor, storeId);
    requireTeamRole(scope, "OWNER", "change roles");
    const target = await lockTargetMember(tx, scope, userId);
    const storeIds = checkStoreGrant(scope, input.role, input.store_ids);
    if (target.role === "OWNER" && input.role !== "OWNER") await assertAnotherOwner(tx, scope.merchantId);
    await tx.query("UPDATE merchant_members SET role = $3, store_ids = $4 WHERE merchant_id = $1 AND user_id = $2",
      [scope.merchantId, userId, input.role, storeIds]);
    // The member may no longer cover this store; look them up across the merchant instead.
    const visibleFrom = storeIds?.[0] ?? storeId;
    const member = (await readMembers(tx, scope.merchantId, visibleFrom)).find((m) => m.user_id === userId);
    if (!member) throw new AppError("INTERNAL", "Member was not saved");
    return member;
  });
}
