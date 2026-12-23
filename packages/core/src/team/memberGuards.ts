// Shared checks for changing an existing membership: the target must be visible under this store, and a merchant
// always keeps at least one active OWNER (owner rows are locked so two owners cannot remove each other at once).
import { AppError } from "@maple/contracts";
import type { PoolClient } from "pg";
import type { MemberRole } from "../access/index.ts";
import type { TeamScope } from "./teamScope.ts";

export interface TargetMember { readonly role: MemberRole; readonly storeIds: string[] | null }

export async function lockTargetMember(tx: PoolClient, scope: TeamScope, userId: string): Promise<TargetMember> {
  const { rows } = await tx.query<{ role: MemberRole; store_ids: string[] | null }>(
    "SELECT role, store_ids FROM merchant_members WHERE merchant_id = $1 AND user_id = $2 AND revoked_at IS NULL FOR UPDATE",
    [scope.merchantId, userId]);
  const row = rows[0];
  if (!row || (row.store_ids !== null && !row.store_ids.includes(scope.storeId))) throw new AppError("NOT_FOUND", "Team member not found");
  return { role: row.role, storeIds: row.store_ids };
}

export async function assertAnotherOwner(tx: PoolClient, merchantId: string): Promise<void> {
  const owners = await tx.query(
    "SELECT user_id FROM merchant_members WHERE merchant_id = $1 AND role = 'OWNER' AND revoked_at IS NULL ORDER BY user_id FOR UPDATE", [merchantId]);
  if ((owners.rowCount ?? 0) <= 1) {
    throw new AppError("INVALID_TRANSITION", "A business needs at least one owner. Add another owner first.", { reason: "LAST_OWNER" });
  }
}
