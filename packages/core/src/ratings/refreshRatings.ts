// The average of every restaurant, a few times a day (07 §15): the last year's stars, each customer's newest only, without the ones staff
// have hidden or whose order was refunded in full since. The search ranks with it (06 §5.1).
import { RATINGS_TO_SHOW } from "@maple/contracts";
import { countsTestOrders } from "../figures/index.ts";
import type { SweepReport, SystemPaymentsDeps } from "../payments/index.ts";

/** Once it shows, it moves in steps of five ratings: from an average before and after one order, anybody could work out its stars. */
const STEP = RATINGS_TO_SHOW;

export async function refreshRatings(deps: Pick<SystemPaymentsDeps, "pool" | "clock"> & { readonly env: string }): Promise<SweepReport> {
  const since = new Date(deps.clock.now().getTime() - 365 * 86_400_000);
  const { rowCount } = await deps.pool.query(
    `UPDATE stores s SET rating_avg = r.average, rating_count = r.n, version = s.version + 1
       FROM (SELECT s2.id, round(avg(v.food_rating), 1) AS average, count(v.food_rating)::int AS n FROM stores s2
               LEFT JOIN (SELECT DISTINCT ON (r.store_id, r.user_id) r.store_id, r.food_rating FROM reviews r JOIN orders o ON o.id = r.order_id
                           WHERE r.status = 'PUBLISHED' AND r.updated_at > $1 AND (o.livemode OR $2) AND o.payment_status = 'CAPTURED' AND o.refund_status <> 'FULL'
                             AND NOT EXISTS (SELECT 1 FROM stores s3 JOIN merchant_members m ON m.merchant_id = s3.merchant_id WHERE s3.id = r.store_id AND m.user_id = r.user_id)
                           ORDER BY r.store_id, r.user_id, r.updated_at DESC) v ON v.store_id = s2.id
              GROUP BY s2.id) r
      WHERE r.id = s.id AND (s.rating_avg IS DISTINCT FROM r.average OR s.rating_count <> r.n)
        AND (s.rating_count < $3 OR r.n < $3 OR abs(r.n - s.rating_count) >= $3)`, [since, countsTestOrders(deps.env), STEP]);
  return { checked: rowCount ?? 0, changed: rowCount ?? 0, failed: 0 };
}
