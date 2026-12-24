// "Connect Square", step 3: one location belongs to one restaurant. The database decides (UNIQUE provider + location), so of
// two restaurants racing for it one wins and the other reads why. A location whose old link is over can be linked again:
// by the same restaurant on its old link, so old orders keep it, or by another one that proved access to it at Square.
import { AppError, type PosLocations } from "@maple/contracts";
import type { PosLocation } from "@maple/adapters";
import type { PoolClient } from "pg";
import { requireRole, type MerchantActor } from "../access/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { auditPos, CONNECTION_COLUMNS, endPosPause, type ConnectionRow } from "./connectionRows.ts";
import { linkOfStore, ownStore, requireRecentOwner } from "./ownStore.ts";
import { openPosSecret, posError, type PosLinkDeps } from "./posDeps.ts";

const taken = () => new AppError("INVALID_TRANSITION", "Another restaurant on DJL Order already uses this Square location", { reason: "LOCATION_TAKEN" });
const usable = (l: PosLocation) => l.active && l.country === "CA" && l.currency === "CAD";

export async function tokenOf(deps: PosLinkDeps, c: ConnectionRow): Promise<string> {
  const secret = await openPosSecret(deps.pool, deps.credentialsKey, c.credentials_secret_ref, c.store_id, c.provider);
  if (!secret) throw new AppError("INVALID_TRANSITION", "Square is no longer connected. Connect it again.", { reason: "NOT_LINKED" });
  return secret.accessToken;
}

/** Runs a read at Square for a person who is waiting. */
export async function askSquare<T>(run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch (thrown) {
    const e = posError(thrown);
    if (!e) throw thrown;
    if (e.kind === "UNAUTHORIZED") throw new AppError("INVALID_TRANSITION", "Square is no longer connected. Connect it again.", { reason: "NOT_LINKED" });
    throw new AppError("PROVIDER_UNAVAILABLE", "Square isn't answering. Try again in a minute.");
  }
}

async function pendingLink(deps: PosLinkDeps, actor: MerchantActor, storeId: string): Promise<ConnectionRow> {
  const c = await inSystemTx(deps.pool, async (tx) => { await ownStore(tx, actor, storeId); return linkOfStore(tx, storeId); });
  if (c?.status !== "PENDING" || c.provider !== "SQUARE") throw new AppError("INVALID_TRANSITION", "There is no location to choose", { reason: "NOT_LINKED" });
  return c;
}

export async function listSquareLocations(deps: PosLinkDeps, actor: MerchantActor, storeId: string): Promise<PosLocations> {
  requireRole(actor, storeId, "OWNER");
  const c = await pendingLink(deps, actor, storeId);
  const token = await tokenOf(deps, c);
  const all = await askSquare(() => deps.adapter.listLocations(token));
  const used = await deps.pool.query<{ loc: string }>(
    "SELECT external_location_id AS loc FROM pos_connections WHERE provider = 'SQUARE' AND status <> 'REVOKED' AND store_id <> $1 AND external_location_id = ANY($2::text[])", [storeId, all.map((l) => l.id)]);
  const inUse = new Set(used.rows.map((r) => r.loc));
  return { locations: all.slice(0, 100).map((l) => ({ id: l.id, name: l.name, city: l.city, state: inUse.has(l.id) ? "TAKEN" as const : usable(l) ? "FREE" as const : "UNUSABLE" as const })) };
}

async function claim(tx: PoolClient, pending: ConnectionRow, locationId: string): Promise<string> {
  const old = (await tx.query<ConnectionRow>(`SELECT ${CONNECTION_COLUMNS} FROM pos_connections c WHERE c.provider = 'SQUARE' AND c.external_location_id = $1 FOR UPDATE`, [locationId])).rows[0];
  if (old && old.status !== "REVOKED") throw taken();
  if (old && old.store_id === pending.store_id) {
    await tx.query("DELETE FROM pos_connections WHERE id = $1", [pending.id]);
    await tx.query(
      `UPDATE pos_connections c SET external_merchant_id = $2, credentials_secret_ref = $3, scopes = p.scopes, capabilities = p.capabilities, status = 'ACTIVE', last_catalog_sync_at = NULL, last_error = NULL
       FROM (SELECT $4::text[] AS scopes, $5::text[] AS capabilities) p WHERE c.id = $1`,
      [old.id, pending.external_merchant_id, pending.credentials_secret_ref, (pending as Scoped).scopes, (pending as Scoped).capabilities]);
    return old.id;
  }
  if (old) await tx.query("UPDATE pos_connections SET external_location_id = external_location_id || '#' || id::text WHERE id = $1", [old.id]);
  await tx.query("UPDATE pos_connections SET external_location_id = $2, status = 'ACTIVE', last_catalog_sync_at = NULL, last_error = NULL WHERE id = $1", [pending.id, locationId]);
  return pending.id;
}
type Scoped = ConnectionRow & { readonly scopes: string[]; readonly capabilities: string[] };

export async function bindSquareLocation(deps: PosLinkDeps, actor: MerchantActor, storeId: string, i: { readonly locationId: string; readonly recentAuthAt: Date | null }): Promise<void> {
  const now = deps.clock.now();
  requireRecentOwner(actor, storeId, i.recentAuthAt, now);
  const seen = await pendingLink(deps, actor, storeId);
  const token = await tokenOf(deps, seen);
  const choice = (await askSquare(() => deps.adapter.listLocations(token))).find((l) => l.id === i.locationId);
  if (!choice || !usable(choice)) throw new AppError("VALIDATION_FAILED", "This Square location can't be used here", { reason: "LOCATION_UNUSABLE" });
  try {
    await inSystemTx(deps.pool, async (tx) => {
      await ownStore(tx, actor, storeId, { lock: true, needs: "SQUARE" });
      const pending = (await tx.query<Scoped>(`SELECT ${CONNECTION_COLUMNS}, c.scopes, c.capabilities FROM pos_connections c WHERE c.id = $1 AND c.status = 'PENDING' FOR UPDATE`, [seen.id])).rows[0];
      if (!pending || pending.credentials_secret_ref !== seen.credentials_secret_ref) throw new AppError("REVISION_CONFLICT", "The connection changed on another screen. Reload.");
      const id = await claim(tx, pending, i.locationId);
      await tx.query("UPDATE stores SET order_source = 'POS', version = version + 1 WHERE id = $1", [storeId]);
      await endPosPause(tx, storeId);
      await auditPos(tx, { action: "pos.connected", storeId, userId: actor.userId, connectionId: id, after: { provider: "SQUARE", location: i.locationId }, now });
    });
  } catch (error) {
    if ((error as { code?: string }).code === "23505") throw taken();
    throw error;
  }
}
