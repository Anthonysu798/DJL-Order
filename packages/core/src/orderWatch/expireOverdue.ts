// The safety net under each order's own timer (order.deadline_timer): an order nobody answered must end, whatever happened to
// its timer, or the card stays on hold for days and the restaurant can no longer accept it (01 §4, INV-4).
import { expireOrder, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

/** The timer comes first; this only looks at what it left behind. */
export const TIMER_GRACE_MS = 60_000;

export async function expireOverdueOrders(deps: Pick<SystemPaymentsDeps, "pool" | "clock" | "logger">): Promise<SweepReport> {
  const { rows } = await deps.pool.query<{ id: string }>(
    "SELECT id FROM orders WHERE fulfillment_status = 'PLACED' AND accept_deadline_at < $1 ORDER BY accept_deadline_at LIMIT 100", [new Date(deps.clock.now().getTime() - TIMER_GRACE_MS)]);
  let changed = 0;
  let failed = 0;
  for (const o of rows) {
    try {
      if (await expireOrder(deps, o.id)) changed++;
    } catch (err) { // one order's trouble must not keep the others waiting
      failed++;
      deps.logger.error("orders.expire_failed", { order_id: o.id, err });
    }
  }
  if (changed > 0) deps.logger.error("orders.timer_missed", { orders: changed }); // the timers should have done this
  return { checked: rows.length, changed, failed };
}
