// A menu that was sent to us (Deliverect): the api keeps the checked, cut-down menu with its event, the worker reads the
// last one. It stays until the next one comes, because the owner's tax answers must be applied to it again.
import type { Pool, PoolClient } from "pg";

export const MENU_EVENT = "deliverect.menu";
export const SOLD_OUT_EVENT = "deliverect.sold_out";

export interface PushedMenu { readonly id: string; readonly menus: readonly unknown[] }

/** In SQL: `w` is a menu of link `c` that is still kept. */
export const IS_MENU_OF_LINK = `w.provider = 'deliverect' AND w.account_ref = c.external_location_id AND w.payload->>'type' = '${MENU_EVENT}' AND w.payload ? 'menus'`;

export async function lastPushedMenu(db: Pick<Pool, "query">, linkId: string): Promise<PushedMenu | null> {
  const { rows } = await db.query<{ id: string; menus: unknown[] }>(
    `SELECT w.id::text, w.payload->'menus' AS menus FROM inbound_webhooks w WHERE w.provider = 'deliverect' AND w.account_ref = $1 AND w.payload->>'type' = '${MENU_EVENT}' AND w.payload ? 'menus' ORDER BY w.id DESC LIMIT 1`, [linkId]);
  return rows[0] ?? null;
}

/** The list that came with a menu is old once the till sent another one after it. */
export async function soldOutIsNewer(tx: PoolClient, linkId: string, menuId: string): Promise<boolean> {
  return ((await tx.query(`SELECT 1 FROM inbound_webhooks w WHERE w.provider = 'deliverect' AND w.account_ref = $1 AND w.payload->>'type' = '${SOLD_OUT_EVENT}' AND w.id > $2 LIMIT 1`, [linkId, menuId])).rowCount ?? 0) > 0;
}

export async function forgetOlderMenus(pool: Pool, linkId: string, id: string): Promise<void> {
  await pool.query(`UPDATE inbound_webhooks w SET payload = w.payload - 'menus' WHERE w.provider = 'deliverect' AND w.account_ref = $1 AND w.payload->>'type' = '${MENU_EVENT}' AND w.payload ? 'menus' AND w.id < $2`, [linkId, id]);
}

/** The link goes to another restaurant: neither the menu nor the sold-out list it sent before is theirs. */
export async function forgetMenus(tx: PoolClient, linkId: string): Promise<void> {
  await tx.query("UPDATE inbound_webhooks w SET payload = w.payload - 'menus' - 'sold_out', processed_at = COALESCE(w.processed_at, w.received_at) WHERE w.provider = 'deliverect' AND w.account_ref = $1 AND (w.payload ? 'menus' OR w.payload ? 'sold_out')", [linkId]);
}
