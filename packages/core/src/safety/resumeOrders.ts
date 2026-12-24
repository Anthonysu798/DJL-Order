// store.resume_orders {store_id}: the last stop is lifted (EC-243). Staff decided about every order that was held; the ones
// they let go on carry on, and a delivery that lost its courier to the stop asks for one again. Own drivers are assigned
// on the board as always.
import { AppError } from "@maple/contracts";
import { askCourierAgain } from "../delivery/index.ts";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { inSystemTx, type SystemPaymentsDeps } from "../payments/index.ts";

export async function resumeStoreOrders(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const { rows } = await deps.pool.query<{ id: string }>(
    `SELECT o.id FROM orders o LEFT JOIN LATERAL (SELECT d.id, d.failure_reason FROM deliveries d WHERE d.order_id = o.id ORDER BY d.attempt DESC LIMIT 1) last ON true
     WHERE o.store_id = $1 AND o.fulfillment_type = 'DELIVERY' AND o.delivery_mode = 'PLATFORM_COURIER_API' AND o.payment_status = 'CAPTURED' AND o.refund_status <> 'FULL' AND o.fulfillment_status IN ('ACCEPTED','PREPARING','READY')
       AND EXISTS (SELECT 1 FROM order_exceptions x WHERE x.order_id = o.id AND x.type = 'SAFETY_STOP' AND x.resolved_by_kind = 'ADMIN')
       AND NOT EXISTS (SELECT 1 FROM order_exceptions x WHERE x.order_id = o.id AND x.type = 'SAFETY_STOP' AND x.status <> 'RESOLVED') AND (last.id IS NULL OR last.failure_reason = 'SAFETY_STOP')
     ORDER BY o.placed_at`, [String(row.payload["store_id"])]);
  for (const o of rows) {
    try {
      await inSystemTx(deps.pool, (tx) => askCourierAgain(tx, o.id, deps.clock.now()));
    } catch (error) {
      if (!(error instanceof AppError)) throw error; // refused: a courier is on it, it moved on, or the store was stopped again
      deps.logger.info("safety.courier_not_asked", { order_id: o.id, code: error.code });
    }
  }
  return { kind: "DONE" };
}
