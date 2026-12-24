// pos_connections: reading, the small note kept in `last_error`, and pausing or reopening the store for POS reasons.
import type { PosConnectionRef, PosProvider } from "@maple/adapters";
import { transitionStore } from "@maple/domain";
import type { PoolClient } from "pg";
import { revokeCredentials } from "../credentials/index.ts";

export type PosStatusRow = "PENDING" | "ACTIVE" | "DEGRADED" | "REVOKED";
/** Facts about the link that aren't its status. Codes and counts only, never text from the provider. */
export interface PosNote {
  /** The owner went back to the tablet; the permission ends once open orders are through. */
  readonly disconnecting?: true | null;
  /** Square refused to renew the permission: it works until it runs out. */
  readonly reconnect?: true | null;
  /** Square said no once; a second no in a row ends the link. */
  readonly refused?: true | null;
  readonly recovering?: true | null;
  readonly sync_failed?: true | null;
  readonly no_tax?: number | null;
  readonly no_price?: number | null;
  /** Dishes whose choices we can't offer truthfully, or that we don't sell. */
  readonly left_out?: number | null;
  /** The till paused the store: `stores.version` right after. Any later change makes the pause somebody else's. */
  readonly paused_version?: number | null;
  /** The timed pause that one covered; it comes back when the till opens again before its end. */
  readonly paused_over?: { readonly reason: string; readonly until: string } | null;
}

export interface ConnectionRow {
  readonly id: string; readonly store_id: string; readonly provider: PosProvider; readonly external_merchant_id: string; readonly external_location_id: string;
  readonly credentials_secret_ref: string; readonly status: PosStatusRow; readonly last_catalog_sync_at: Date | null; readonly last_error: string | null; readonly created_at: Date;
}
export const CONNECTION_COLUMNS = "c.id, c.store_id, c.provider, c.external_merchant_id, c.external_location_id, c.credentials_secret_ref, c.status, c.last_catalog_sync_at, c.last_error, c.created_at";

export function noteOf(lastError: string | null): PosNote {
  try { return lastError === null ? {} : (JSON.parse(lastError) as PosNote); } catch { return {}; }
}

/** Merges into the note; null removes a key. */
export async function setNote(tx: Pick<PoolClient, "query">, id: string, patch: PosNote): Promise<void> {
  await tx.query("UPDATE pos_connections SET last_error = NULLIF(jsonb_strip_nulls(COALESCE(last_error, '{}')::jsonb || $2::jsonb)::text, '{}') WHERE id = $1", [id, JSON.stringify(patch)]);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Erases a link's keys. A Deliverect link has none of its own: DJL Order's one pair serves every restaurant. */
export async function dropSecret(tx: PoolClient, ref: string, now: Date): Promise<void> {
  if (UUID.test(ref)) await revokeCredentials(tx, ref, now);
}

/** An attempt nobody finished makes room for a new one. A Deliverect link may be an old one taken up again, with orders on it. */
export async function dropPending(tx: PoolClient, c: ConnectionRow, now: Date): Promise<void> {
  await dropSecret(tx, c.credentials_secret_ref, now);
  await tx.query(c.provider === "DELIVERECT" ? "UPDATE pos_connections SET status = 'REVOKED', last_error = NULL WHERE id = $1 AND status = 'PENDING'" : "DELETE FROM pos_connections WHERE id = $1 AND status = 'PENDING'", [c.id]);
}

export const toRef = (c: ConnectionRow, accessToken: string): PosConnectionRef => ({
  id: c.id, provider: c.provider, externalMerchantId: c.external_merchant_id, externalLocationId: c.external_location_id, accessToken,
});

/** The store first, then the link: every write in this module takes them in this order. */
export async function lockConnection(tx: PoolClient, id: string): Promise<ConnectionRow | null> {
  await tx.query("SELECT 1 FROM stores WHERE id = (SELECT store_id FROM pos_connections WHERE id = $1) FOR UPDATE", [id]);
  return (await tx.query<ConnectionRow>(`SELECT ${CONNECTION_COLUMNS} FROM pos_connections c WHERE c.id = $1 FOR UPDATE`, [id])).rows[0] ?? null;
}

/** A short pause would end by itself and reopen the store, so it is replaced too; any other pause stays as it is. */
export async function pauseForPos(tx: PoolClient, storeId: string, reason: "POS_DISCONNECTED" | "POS_STALE"): Promise<boolean> {
  transitionStore({ from: "LIVE", to: "PAUSED", actor: "SYSTEM" });
  const r = await tx.query(
    `UPDATE stores SET status = 'PAUSED', pause_reason = $2, paused_until = NULL, version = version + 1
     WHERE id = $1 AND (status = 'LIVE' OR (status = 'PAUSED' AND paused_until IS NOT NULL AND pause_reason IN ('MANUAL','MISSED_ORDERS')))`, [storeId, reason]);
  return (r.rowCount ?? 0) > 0;
}

/** The POS reason is gone. If card payments stopped meanwhile, the store stays paused for that instead. */
export async function endPosPause(tx: PoolClient, storeId: string, reasons: readonly ("POS_DISCONNECTED" | "POS_STALE" | "MANUAL")[] = ["POS_DISCONNECTED", "POS_STALE"]): Promise<void> {
  transitionStore({ from: "PAUSED", to: "LIVE", actor: "SYSTEM" });
  await tx.query(
    `UPDATE stores s SET status = CASE WHEN p.ok THEN 'LIVE' ELSE 'PAUSED' END, pause_reason = CASE WHEN p.ok THEN NULL ELSE 'PAYMENTS_RESTRICTED' END, version = s.version + 1
     FROM (SELECT EXISTS (SELECT 1 FROM stripe_accounts a JOIN stores x ON x.merchant_id = a.merchant_id WHERE x.id = $1 AND a.card_payments_status = 'active') AS ok) p
     WHERE s.id = $1 AND s.status = 'PAUSED' AND s.pause_reason = ANY($2::text[])`, [storeId, [...reasons]]);
}

export async function auditPos(tx: PoolClient, a: { readonly action: string; readonly storeId: string; readonly userId: string | null; readonly connectionId: string; readonly after: Record<string, unknown>; readonly now: Date }): Promise<void> {
  await tx.query(
    `INSERT INTO audit_log (occurred_at, actor_kind, actor_id, channel, action, target_kind, target_id, after, request_id) VALUES ($1, $2, $3, 'pos', $4, 'store', $5, $6, $7)`,
    [a.now, a.userId ? "MERCHANT" : "SYSTEM", a.userId, a.action, a.storeId, JSON.stringify(a.after), `pos:${a.connectionId}`]);
}
