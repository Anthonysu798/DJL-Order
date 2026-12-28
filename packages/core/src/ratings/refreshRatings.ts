// The average of every restaurant, a few times a day: the last year's stars, without the ones staff have hidden. The search ranks with
// it (06 §5.1). Not on every rating: each change of a store's row would interrupt the owner who has its settings open.
import type { SweepReport, SystemPaymentsDeps } from "../payments/index.ts";
import { countsTestOrders } from "../figures/index.ts";

export async function refreshRatings(deps: Pick<SystemPaymentsDeps, "pool" | "clock"> & { readonly env: string }): Promise<SweepReport> {
  const since = new Date(deps.clock.now().getTime() - 365 * 86_400_000);
  const { rowCount } = await deps.pool.query(
    `UPDATE stores s SET rating_avg = r.average, rating_count = r.n, version = s.version + 1
       FROM (SELECT s2.id, round(avg(v.food_rating), 2) AS average, count(v.food_rating)::int AS n FROM stores s2
               LEFT JOIN (SELECT r.store_id, r.food_rating FROM reviews r JOIN orders o ON o.id = r.order_id WHERE r.status = 'PUBLISHED' AND r.updated_at > $1 AND (o.livemode OR $2)) v ON v.store_id = s2.id
              GROUP BY s2.id) r
      WHERE r.id = s.id AND (s.rating_avg IS DISTINCT FROM r.average OR s.rating_count <> r.n)`, [since, countsTestOrders(deps.env)]);
  return { checked: rowCount ?? 0, changed: rowCount ?? 0, failed: 0 };
}
