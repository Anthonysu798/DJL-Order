// Which till gets a new order's ticket, decided once when the order is placed and kept on it, so a later change of till
// never moves an open order (EC-262). Null: tablet only. A link that is paused, ended or switched off gets no new order,
// and neither does an order with nothing from that till (the old menu is still the live one).
import type { PoolClient } from "pg";
import { capabilityEnabled } from "../access/index.ts";

/** `keys`: the stable keys of the order's dishes and choices. */
export async function posRouteFor(tx: PoolClient, storeId: string, keys: readonly string[]): Promise<string | null> {
  const { rows } = await tx.query<{ id: string; provider: string; province: string; city: string }>(
    `SELECT c.id, c.provider, s.province, s.city FROM pos_connections c JOIN stores s ON s.id = c.store_id
     WHERE c.store_id = $1 AND c.status = 'ACTIVE'
       AND EXISTS (SELECT 1 FROM external_mappings m WHERE m.pos_connection_id = c.id AND m.entity IN ('ITEM','MODIFIER_OPTION') AND m.stable_key = ANY($2::text[]))`, [storeId, [...keys]]);
  const c = rows[0];
  if (!c) return null;
  // The mock till exists only in local and test environments and has no switch.
  if (c.provider !== "MOCK" && !await capabilityEnabled(tx, `pos.${c.provider.toLowerCase()}`, { storeId, province: c.province, city: c.city })) return null;
  return c.id;
}
