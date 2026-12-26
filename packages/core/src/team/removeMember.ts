// DELETE /v1/merchant/stores/{id}/members/{user_id} (OWNER only, 08 §2). Soft removal (revoked_at): the member's next
// request loads no access for this merchant. The last active OWNER cannot be removed, not even by themselves.
import { withActor } from "@maple/db";
import { merchantDbContext, requireRecentAuth, requireRole, type MerchantActor } from "../access/index.ts";
import { assertAnotherOwner, lockTargetMember } from "./memberGuards.ts";
import { loadTeamScope, requireTeamRole, type TeamDeps } from "./teamScope.ts";

export async function removeMember(
  deps: Pick<TeamDeps, "pool" | "clock">, actor: MerchantActor, storeId: string, userId: string, recentAuthAt: Date | null,
): Promise<{ removed: true }> {
  requireRole(actor, storeId, "OWNER");
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const scope = await loadTeamScope(tx, actor, storeId);
    requireTeamRole(scope, "OWNER", "remove team members");
    const target = await lockTargetMember(tx, scope, userId);
    if (target.role === "OWNER") {
      requireRecentAuth(recentAuthAt, now); // staff can always be let go at once; an owner only by somebody who proves it's them
      await assertAnotherOwner(tx, scope.merchantId);
    }
    await tx.query("UPDATE merchant_members SET revoked_at = $3 WHERE merchant_id = $1 AND user_id = $2", [scope.merchantId, userId, now]);
    return { removed: true as const };
  });
}
