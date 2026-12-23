// GET availability overlay for the merchant board (specs/02 §4; STAFF+): entries still in force now.
import type { AvailabilityList } from "@maple/contracts";
import type { MerchantActor } from "../access/index.ts";
import { AVAILABILITY_COLUMNS, entryToWire, type AvailabilityDbRow } from "./availabilityRows.ts";
import { inStore, type CatalogDeps } from "./storeScope.ts";

export async function listAvailability(deps: CatalogDeps, actor: MerchantActor, input: { readonly storeId: string }): Promise<AvailabilityList> {
  return inStore(deps, actor, input.storeId, "STAFF", async (tx, store) => {
    const { rows } = await tx.query<AvailabilityDbRow>(
      `SELECT ${AVAILABILITY_COLUMNS} FROM item_availability
       WHERE store_id = $1 AND (unavailable_until IS NULL OR unavailable_until > $2) ORDER BY kind, stable_key`,
      [store.id, deps.clock.now()]);
    return { entries: rows.map(entryToWire) };
  });
}
