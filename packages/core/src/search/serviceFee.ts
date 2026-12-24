// S4: what the customer pays DJL Order on an order at each store, so the first price they see already names it. The same
// policy the quote uses (quote/createQuote feePolicyFor): the store's own one in force, else the platform's.
import type { ClientBase } from "pg";

/** Store id → cents; 0 when the restaurant pays the fee or there is none. One query for the whole page of results. */
export async function customerServiceFees(tx: ClientBase, storeIds: readonly string[], at: Date): Promise<ReadonlyMap<string, number>> {
  if (storeIds.length === 0) return new Map();
  const { rows } = await tx.query<{ store_id: string; cents: string | null }>(
    `SELECT s.id AS store_id, (SELECT CASE WHEN f.payer = 'CUSTOMER' THEN f.amount_cents ELSE 0 END FROM fee_policies f
        WHERE (f.store_id = s.id OR f.store_id IS NULL) AND f.effective_from <= $2 AND (f.effective_to IS NULL OR f.effective_to > $2)
        ORDER BY f.store_id NULLS LAST LIMIT 1) AS cents
       FROM unnest($1::uuid[]) AS s(id)`, [storeIds, at]);
  return new Map(rows.map((r) => [r.store_id, Number(r.cents ?? 0)]));
}
