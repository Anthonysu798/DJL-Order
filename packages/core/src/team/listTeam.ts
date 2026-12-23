// GET /v1/merchant/stores/{id}/members (MANAGER+, 08 §7 Team): active members and open invites for this store.
import type { TeamResponse } from "@maple/contracts";
import { withActor } from "@maple/db";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import { readMembers, readOpenInvites } from "./teamRows.ts";
import { loadTeamScope, requireTeamRole, type TeamDeps } from "./teamScope.ts";

export async function listTeam(deps: Pick<TeamDeps, "pool" | "clock">, actor: MerchantActor, storeId: string): Promise<TeamResponse> {
  requireRole(actor, storeId, "MANAGER");
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const scope = await loadTeamScope(tx, actor, storeId);
    requireTeamRole(scope, "MANAGER", "see the team");
    return {
      merchant_id: scope.merchantId,
      members: await readMembers(tx, scope.merchantId, storeId),
      invites: await readOpenInvites(tx, scope.merchantId, storeId, now),
    };
  });
}
