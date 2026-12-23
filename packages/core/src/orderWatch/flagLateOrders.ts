// Orders running late right now (09 §4 LATE_ORDER, 05 §7.4): not ready 15 minutes after the promise, or not at the door
// 20 minutes after it. The customer is told once, and staff get one item per order.
import { MINUTE_MS } from "@maple/domain";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx, openException, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

type Deps = Pick<SystemPaymentsDeps, "pool" | "clock" | "logger">;
const READY_LATE_MS = 15 * MINUTE_MS;
const DOOR_LATE_MS = 20 * MINUTE_MS;

export async function flagLateOrders(deps: Deps): Promise<SweepReport> {
  const now = deps.clock.now();
  const changed = await inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ id: string; store_id: string; promised_at: Date }>(
      `SELECT o.id, o.store_id, CASE WHEN o.fulfillment_status IN ('ACCEPTED','PREPARING') AND o.promised_ready_at < $1 THEN o.promised_ready_at ELSE o.promised_dropoff_at END AS promised_at
       FROM orders o
       WHERE ((o.fulfillment_status IN ('ACCEPTED','PREPARING') AND o.promised_ready_at < $1)
           OR (o.fulfillment_type = 'DELIVERY' AND o.fulfillment_status IN ('ACCEPTED','PREPARING','READY','OUT_FOR_DELIVERY') AND o.promised_dropoff_at < $2))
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
