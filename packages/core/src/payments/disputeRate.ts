// 04 §8: a store whose customers dispute more than 0.5% of its charged orders over 30 days gets a closer look. The counts
// travel with the staff case, so a person can tell one unlucky order from a pattern.
import type { PoolClient } from "pg";

const DAYS = 30;
const ONE_IN = 200; // 0.5%

export async function disputeRate(tx: PoolClient, storeId: string, now: Date): Promise<{ store_disputes_30_days: number; store_orders_30_days: number; above_dispute_limit: boolean }> {
  const { rows } = await tx.query<{ disputed: number; charged: number }>(
    `SELECT (SELECT count(DISTINCT d.order_id)::int FROM disputes d JOIN orders o ON o.id = d.order_id WHERE o.store_id = $1 AND d.created_at > $2::timestamptz - make_interval(days => $3)) AS disputed,
            (SELECT count(*)::int FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.store_id = $1 AND o.placed_at > $2::timestamptz - make_interval(days => $3) AND p.amount_captured_cents > 0) AS charged`,
    [storeId, now, DAYS]);
  const { disputed, charged } = rows[0] ?? { disputed: 0, charged: 0 };
  return { store_disputes_30_days: disputed, store_orders_30_days: charged, above_dispute_limit: disputed * ONE_IN > charged };
}
