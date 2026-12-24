// "Sold out" at the till → sold out here (02 §4, §10.5). Its rows carry the reason POS, and only those are ever changed or
// removed here: what a person marked on the tablet stays until a person or its own end time clears it.
import type { PosAdapter, PosSoldOut } from "@maple/adapters";
import type { PoolClient } from "pg";
import type { ConnectionRow } from "./connectionRows.ts";

export interface SoldOutNews {
  /** Everything that is off now; null: only the changes are known. */
  readonly all: readonly PosSoldOut[] | null;
  readonly changes: readonly (PosSoldOut & { readonly off: boolean })[];
}

interface Target { readonly kind: "ITEM" | "OPTION"; readonly key: string }

/** One thing at the till can be several of ours: a drink alone and the same drink in a combo. */
async function targets(tx: PoolClient, adapter: PosAdapter, connectionId: string): Promise<Map<string, Target[]>> {
  const { rows } = await tx.query<{ entity: "ITEM" | "MODIFIER_OPTION"; key: string; id: string; shared: string | null }>(
    "SELECT entity, stable_key AS key, external_id AS id, external_version AS shared FROM external_mappings WHERE pos_connection_id = $1 AND entity IN ('ITEM','MODIFIER_OPTION')", [connectionId]);
  const found = new Map<string, Target[]>();
  for (const r of rows) {
    const own = adapter.soldOutId?.(r.entity, r.id) ?? r.id;
    for (const id of new Set([own, r.shared ?? own])) found.set(id, [...(found.get(id) ?? []), { kind: r.entity === "ITEM" ? "ITEM" : "OPTION", key: r.key }]);
  }
  return found;
}

async function off(tx: PoolClient, storeId: string, t: Target, until: string | null, now: Date): Promise<void> {
  await tx.query(
    `INSERT INTO item_availability (store_id, stable_key, kind, unavailable_until, reason, set_by, set_at) VALUES ($1, $2, $3, $4, 'POS', NULL, $5)
     ON CONFLICT (store_id, kind, stable_key) DO UPDATE SET unavailable_until = EXCLUDED.unavailable_until, reason = 'POS', set_by = NULL, set_at = EXCLUDED.set_at
     WHERE item_availability.reason = 'POS' OR item_availability.unavailable_until <= $5`, [storeId, t.key, t.kind, until, now]);
}

export async function applySoldOut(tx: PoolClient, adapter: PosAdapter, c: Pick<ConnectionRow, "id" | "store_id">, news: SoldOutNews, now: Date): Promise<void> {
  const known = await targets(tx, adapter, c.id);
  for (const change of news.changes) {
    for (const t of known.get(change.externalId) ?? []) {
      if (change.off) await off(tx, c.store_id, t, change.until, now);
      else await tx.query("DELETE FROM item_availability WHERE store_id = $1 AND kind = $2 AND stable_key = $3 AND reason = 'POS'", [c.store_id, t.kind, t.key]);
    }
  }
  if (news.all === null) return;
  const wanted = news.all.flatMap((s) => (known.get(s.externalId) ?? []).map((t) => ({ t, until: s.until })));
  await tx.query("DELETE FROM item_availability WHERE store_id = $1 AND reason = 'POS' AND NOT (kind || ' ' || stable_key = ANY($2::text[]))", [c.store_id, wanted.map((w) => `${w.t.kind} ${w.t.key}`)]);
  for (const w of wanted) await off(tx, c.store_id, w.t, w.until, now);
}
