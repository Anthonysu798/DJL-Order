// Onboarding is OWNER-only (08 §10). The session's access list answers 404/403 up front; inside the transaction the
// merchant_members row is re-read as the authority (it may have changed since the request started).
import { AppError } from "@maple/contracts";
import type { DbActorContext } from "@maple/db";
import type { PoolClient } from "pg";
import { merchantDbContext, type MemberRole, type MerchantActor } from "../access/index.ts";

export async function requireMerchantOwner(tx: PoolClient, merchantId: string, userId: string, opts: { allStores?: boolean } = {}): Promise<void> {
  const { rows } = await tx.query<{ role: MemberRole; store_ids: string[] | null }>(
    "SELECT role, store_ids FROM merchant_members WHERE merchant_id = $1 AND user_id = $2 AND revoked_at IS NULL", [merchantId, userId]);
  const row = rows[0];
  if (!row) throw new AppError("NOT_FOUND", "Business not found");
  if (row.role !== "OWNER" || (opts.allStores && row.store_ids !== null)) throw new AppError("ROLE_NOT_ALLOWED", "Only an owner can set up the business");
}

export interface DraftStore { readonly id: string; readonly merchantId: string; readonly version: number; readonly province: string; readonly reapplyAfter: Date | null }

/** Locks the store row; onboarding edits only DRAFT stores (after submit, settings screens take over). */
export async function lockDraftStore(tx: PoolClient, storeId: string, userId: string, expectedVersion?: number): Promise<DraftStore> {
  const { rows } = await tx.query<{ id: string; merchant_id: string; status: string; version: number; province: string; reapply_after: Date | null }>(
    "SELECT id, merchant_id, status, version, province, reapply_after FROM stores WHERE id = $1 FOR UPDATE", [storeId]);
  const row = rows[0];
  if (!row) throw new AppError("NOT_FOUND", "Store not found");
  await requireMerchantOwner(tx, row.merchant_id, userId);
  if (row.status !== "DRAFT") throw new AppError("INVALID_TRANSITION", "This store was already submitted. Change it from Settings.", { status: row.status });
  if (expectedVersion !== undefined && row.version !== expectedVersion) {
    throw new AppError("REVISION_CONFLICT", "This store was changed elsewhere. Reload and try again.", { current_version: row.version });
  }
  return { id: row.id, merchantId: row.merchant_id, version: row.version, province: row.province, reapplyAfter: row.reapply_after };
}

export function ownerDbContext(actor: MerchantActor, extraMerchantId?: string): DbActorContext {
  const base = merchantDbContext(actor);
  return extraMerchantId ? { ...base, merchantIds: [...actor.merchantIds, extraMerchantId] } : base;
}
