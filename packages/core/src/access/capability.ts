// Fail-closed capability check (specs/09 §3.1): AND over every matching row; no GLOBAL row ⇒ OFF.
// Read inside the caller's transaction and never cached, so a kill switch works on the very next request (PRD §7.1 #9).
import type { ClientBase, PoolClient } from "pg";

export interface CapabilityScope { readonly storeId?: string; readonly province?: string; readonly city?: string }

/** A city switch holds for the city however it is written: "North York" is Toronto (city_key_of, 0053). A store is judged by
 *  its own key, which also knows that every Ontario postal code with an M is Toronto; the typed city is for places without a store. */
export async function capabilityEnabled(tx: Pick<ClientBase, "query">, key: string, scope: CapabilityScope = {}): Promise<boolean> {
  const { rows } = await tx.query<{ scope_kind: string; enabled: boolean }>(
    `SELECT scope_kind, enabled FROM capabilities WHERE key = $1 AND (
       scope_kind = 'GLOBAL' OR (scope_kind = 'PROVINCE' AND scope_value = $2)
       OR (scope_kind = 'CITY' AND city_key_of($2, scope_value) = COALESCE((SELECT s.city_key FROM stores s WHERE s.id = NULLIF($4, '')::uuid), city_key_of($2, $3))) OR (scope_kind = 'STORE' AND scope_value = $4))`,
    [key, scope.province ?? "", scope.city ?? "", scope.storeId ?? ""]);
  return rows.some((r) => r.scope_kind === "GLOBAL") && rows.every((r) => r.enabled);
}

const COURIER_KEY: Readonly<Record<string, string>> = { UBER_DIRECT: "delivery.uber_direct", DOORDASH_DRIVE: "delivery.doordash_drive", MOCK: "delivery.mock" };

/** A courier can be sent for this store: the practice courier (local development), or a company that is switched on for its
 *  area and connected with the restaurant's own account (M11 §4.6). */
export async function anyCourierEnabled(tx: PoolClient, scope: CapabilityScope & { readonly storeId: string }): Promise<boolean> {
  if (await capabilityEnabled(tx, "delivery.mock", scope)) return true;
  const { rows } = await tx.query<{ provider: string }>("SELECT provider FROM store_couriers($1)", [scope.storeId]);
  for (const r of rows) if (await capabilityEnabled(tx, COURIER_KEY[r.provider] ?? "", scope)) return true;
  return false;
}
