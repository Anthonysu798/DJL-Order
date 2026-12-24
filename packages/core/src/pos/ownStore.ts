// Whose restaurant is this? These use cases run as app_system (only it may read keys), so row-level security doesn't
// protect them: the actor's own merchants are named in the query, and somebody else's restaurant is a 404.
import { AppError } from "@maple/contracts";
import type { PoolClient } from "pg";
import { capabilityEnabled, requireRole, type MerchantActor } from "../access/index.ts";
import { PAYMENTS_RECENT_AUTH_MS } from "../payments/index.ts";
import { CONNECTION_COLUMNS, type ConnectionRow } from "./connectionRows.ts";

export interface OwnStore { readonly id: string; readonly province: string; readonly city: string; readonly status: string }

export function requireRecentOwner(actor: MerchantActor, storeId: string, recentAuthAt: Date | null, now: Date): void {
  requireRole(actor, storeId, "OWNER");
  if (!recentAuthAt || now.getTime() - recentAuthAt.getTime() > PAYMENTS_RECENT_AUTH_MS) throw new AppError("STEP_UP_REQUIRED", "For your security, confirm it's you with a new code first.");
}

export async function ownStore(tx: PoolClient, actor: MerchantActor, storeId: string, o: { readonly lock?: boolean; readonly needs?: "SQUARE" | "DELIVERECT" } = {}): Promise<OwnStore> {
  const { rows } = await tx.query<OwnStore>(
    `SELECT id, province, city, status FROM stores WHERE id = $1 AND merchant_id = ANY($2::uuid[])${o.lock ? " FOR UPDATE" : ""}`, [storeId, [...actor.merchantIds]]);
  const s = rows[0];
  if (!s) throw new AppError("NOT_FOUND", "Store not found");
  if (o.needs && !await capabilityEnabled(tx, `pos.${o.needs.toLowerCase()}`, { storeId, province: s.province, city: s.city })) throw new AppError("PROVIDER_UNAVAILABLE", "This till can't be connected right now", { reason: "SWITCHED_OFF" });
  return s;
}

/** The one link that isn't over; else the last one that is, so the page can say so. */
export async function linkOfStore(tx: Pick<PoolClient, "query">, storeId: string, over = false): Promise<ConnectionRow | null> {
  const { rows } = await tx.query<ConnectionRow>(
    `SELECT ${CONNECTION_COLUMNS} FROM pos_connections c WHERE c.store_id = $1 AND ($2 OR c.status <> 'REVOKED') ORDER BY (c.status = 'REVOKED'), c.created_at DESC LIMIT 1`, [storeId, over]);
  return rows[0] ?? null;
}
