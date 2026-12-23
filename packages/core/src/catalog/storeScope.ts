// Runs a catalog use case for one store as a merchant user: role check, RLS transaction, store row, DB error mapping.
import { AppError } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { Clock } from "@maple/domain";
import type { ClientBase, Pool } from "pg";
import { merchantDbContext, requireRole, type MemberRole, type MerchantActor } from "../access/index.ts";

export interface CatalogDeps {
  readonly pool: Pool;
  readonly clock: Clock;
}

export interface StoreRow {
  readonly id: string;
  readonly timezone: string;
  readonly activeMenuVersionId: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Postgres errors that mean something to the caller; anything else stays an internal error. */
export function mapDbError(error: unknown): unknown {
  const code = (error as { code?: unknown }).code;
  if (code === "55000") return new AppError("VERSION_IMMUTABLE", "Published menu versions cannot change"); // CAT-002 trigger
  if (code === "23505") return new AppError("REVISION_CONFLICT", "The menu changed at the same time; reload and retry");
  if (code === "23514" || code === "23502" || code === "23503") return new AppError("VALIDATION_FAILED", "The menu does not fit the stored format");
  return error;
}

/**
 * The store row, only if it belongs to one of the actor's merchants. Stores that are LIVE are readable by anyone
 * through RLS (public_read), so the merchant filter here is what keeps another tenant's store a 404.
 */
async function loadOwnStore(tx: ClientBase, storeId: string, merchantIds: readonly string[], lock: boolean): Promise<StoreRow> {
  const { rows } = await tx.query<{ id: string; timezone: string; active_menu_version_id: string | null }>(
    `SELECT id, timezone, active_menu_version_id FROM stores WHERE id = $1 AND merchant_id = ANY ($2::uuid[])${lock ? " FOR UPDATE" : ""}`,
    [storeId, merchantIds],
  );
  const row = rows[0];
  if (!row) throw new AppError("NOT_FOUND", "Store not found");
  return { id: row.id, timezone: row.timezone, activeMenuVersionId: row.active_menu_version_id };
}

export interface ScopeOptions {
  /** SELECT … FOR UPDATE on the store row: serializes publish and draft creation per store (02 §5.1). */
  readonly lockStore?: boolean;
}

/** Not your store (or no such store) → NOT_FOUND; your store but too low a role → ROLE_NOT_ALLOWED (08 §2). */
export async function inStore<T>(
  deps: CatalogDeps, actor: MerchantActor, storeId: string, minimum: MemberRole,
  fn: (tx: ClientBase, store: StoreRow) => Promise<T>, options: ScopeOptions = {},
): Promise<T> {
  requireRole(actor, storeId, minimum);
  if (!UUID.test(storeId)) throw new AppError("NOT_FOUND", "Store not found");
  try {
    return await withActor(deps.pool, merchantDbContext(actor), async (tx) =>
      fn(tx, await loadOwnStore(tx, storeId, actor.merchantIds, options.lockStore === true)));
  } catch (error) {
    throw mapDbError(error);
  }
}
