// Orders running late right now (09 §4 LATE_ORDER, 05 §7.4): not ready 15 minutes after the promise, or not at the door
// 20 minutes after it. The customer is told once, and staff get one item per order. A food-safety stop is not lateness
// (EC-243): nobody hears "running late" while the kitchen is stopped, and the time it was stopped is added to the promise.
import { MINUTE_MS } from "@maple/domain";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx, openException, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

type Deps = Pick<SystemPaymentsDeps, "pool" | "clock" | "logger">;
const READY_LATE_MS = 15 * MINUTE_MS;
const DOOR_LATE_MS = 20 * MINUTE_MS;
/** How long the store was stopped since this order was placed; stops that overlap count once. */
const STOPPED_FOR = `COALESCE((SELECT sum(upper(r) - lower(r)) FROM unnest((SELECT range_agg(tstzrange(GREATEST(i.opened_at, o.placed_at), i.closed_at))
  FROM safety_incidents i WHERE i.store_id = o.store_id AND i.closed_at > o.placed_at)) r), interval '0')`;

export async function flagLateOrders(deps: Deps): Promise<SweepReport> {
  const now = deps.clock.now();
  const changed = await inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ id: string; store_id: string; promised_at: Date }>(
      `SELECT o.id, o.store_id, CASE WHEN o.fulfillment_status IN ('ACCEPTED','PREPARING') AND p.ready_at < $1 THEN p.ready_at ELSE p.door_at END AS promised_at
       FROM orders o CROSS JOIN LATERAL (SELECT ${STOPPED_FOR} AS lost OFFSET 0) l
         CROSS JOIN LATERAL (SELECT o.promised_ready_at + l.lost AS ready_at, o.promised_dropoff_at + l.lost AS door_at) p
       WHERE ((o.fulfillment_status IN ('ACCEPTED','PREPARING') AND o.promised_ready_at < $1 AND p.ready_at < $1)
           OR (o.fulfillment_type = 'DELIVERY' AND o.fulfillment_status IN ('ACCEPTED','PREPARING','READY','OUT_FOR_DELIVERY') AND o.promised_dropoff_at < $2 AND p.door_at < $2))
         AND NOT store_safety_stopped(o.store_id)
         AND NOT EXISTS (SELECT 1 FROM order_exceptions x WHERE x.order_id = o.id AND x.type = 'LATE_ORDER')
       ORDER BY o.placed_at LIMIT 100 FOR UPDATE OF o SKIP LOCKED`, [new Date(now.getTime() - READY_LATE_MS), new Date(now.getTime() - DOOR_LATE_MS)]);
    for (const o of rows) {
      await openException(tx, { orderId: o.id, storeId: o.store_id, type: "LATE_ORDER", severity: "P2", slaMinutes: 10,
        details: { minutes_late: Math.floor((now.getTime() - o.promised_at.getTime()) / MINUTE_MS) }, now });
      // Same words and key as the restaurant's second "more time", so nobody hears the same news twice.
      await enqueueEffect(tx, { topic: "notify.send", aggregateId: o.id, effectKey: `notify:${o.id}:order.delayed.2`, availableAt: now,
        payload: { order_id: o.id, audience: "CUSTOMER", template: "order.delayed.2" } });
    }
    return rows.length;
  });
  return { checked: changed, changed, failed: 0 };
}
