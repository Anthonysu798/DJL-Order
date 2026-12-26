// Who may manage which part of a merchant's team (specs/08 §2). The store in the URL picks the merchant; the caller's
// merchant_members row (read inside the transaction) is the authority for their role and store scope.
import { AppError } from "@maple/contracts";
import type { Clock } from "@maple/domain";
import type { Pool, PoolClient } from "pg";
import type { MemberRole, MerchantActor } from "../access/index.ts";
import type { AuthCrypto } from "../identity/index.ts";

export interface TeamDeps {
  readonly pool: Pool;
  readonly clock: Clock;
  /** Same HMAC as OTP challenges, so an invite can be matched to the address that later signs in. */
  readonly crypto: Pick<AuthCrypto, "normalizeEmail" | "destinationHash">;
  /** Encrypts the invitee's address until the invite email is sent. */
  readonly piiKey: Uint8Array;
}

export interface TeamScope {
  readonly storeId: string;
  readonly merchantId: string;
  readonly actorRole: MemberRole;
  /** null = all stores of the merchant. */
  readonly actorStoreIds: readonly string[] | null;
  readonly merchantStoreIds: readonly string[];
}

export const ROLE_RANK: Readonly<Record<MemberRole, number>> = { STAFF: 1, MANAGER: 2, OWNER: 3 };

export async function loadTeamScope(tx: PoolClient, actor: MerchantActor, storeId: string): Promise<TeamScope> {
  const store = await tx.query<{ merchant_id: string }>(
    "SELECT merchant_id FROM stores WHERE id = $1 AND merchant_id = ANY ($2::uuid[])", [storeId, actor.merchantIds]);
  const merchantId = store.rows[0]?.merchant_id;
  if (!merchantId) throw new AppError("NOT_FOUND", "Store not found");
  const me = await tx.query<{ role: MemberRole; store_ids: string[] | null }>(
    "SELECT role, store_ids FROM merchant_members WHERE merchant_id = $1 AND user_id = $2 AND revoked_at IS NULL", [merchantId, actor.userId]);
  const row = me.rows[0];
  if (!row || (row.store_ids !== null && !row.store_ids.includes(storeId))) throw new AppError("NOT_FOUND", "Store not found");
  const stores = await tx.query<{ id: string }>("SELECT id FROM stores WHERE merchant_id = $1", [merchantId]);
  return { storeId, merchantId, actorRole: row.role, actorStoreIds: row.store_ids, merchantStoreIds: stores.rows.map((s) => s.id) };
}

export function requireTeamRole(scope: TeamScope, minimum: MemberRole, action: string): void {
  if (ROLE_RANK[scope.actorRole] < ROLE_RANK[minimum]) throw new AppError("ROLE_NOT_ALLOWED", `Only a ${minimum} can ${action}`);
}

/**
 * The stores a grant may cover: only this merchant's, and never more than the caller's own scope.
 * OWNER grants always cover every store (an owner signs for the whole business).
 */
export function checkStoreGrant(scope: TeamScope, role: MemberRole, storeIds: readonly string[] | null): readonly string[] | null {
  if (role === "OWNER") {
    if (storeIds !== null) throw new AppError("VALIDATION_FAILED", "Owners have access to every store", { fields: [{ path: "store_ids", code: "must_be_null" }] });
    return null;
  }
  // Asked first, so that a limited manager hears the same about a sibling store as about one that doesn't exist (RT-020).
  const mine = scope.actorStoreIds;
  if (mine !== null && (storeIds === null || storeIds.some((id) => !mine.includes(id)))) {
    throw new AppError("ROLE_NOT_ALLOWED", "You can only give access to stores you manage");
  }
  if (storeIds !== null) {
    if (storeIds.length === 0) throw new AppError("VALIDATION_FAILED", "Pick at least one store", { fields: [{ path: "store_ids", code: "too_small" }] });
    for (const [i, id] of storeIds.entries()) {
      if (!scope.merchantStoreIds.includes(id)) throw new AppError("VALIDATION_FAILED", "Unknown store", { fields: [{ path: `store_ids.${i}`, code: "unknown" }] });
    }
  }
  return storeIds === null ? null : [...new Set(storeIds)];
}

