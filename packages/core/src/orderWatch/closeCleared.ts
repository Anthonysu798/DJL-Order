// ADM-010 (09 §4): "unknown" items are checked again every two minutes and close themselves once the answer is in, and
// so does a late order that has ended or a dispute the restaurant won. A person's own judgment (failed charge, allergy, lost
// dispute, …) is never closed here.
import type { PoolClient } from "pg";
import { asProviderError, inSystemTx, requeryPayment, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

const REQUERY_LIMIT = 20;
const ENDED = "('COMPLETED','CANCELED','REJECTED','EXPIRED','DELIVERED')";
const STUCK = (topics: string) => `EXISTS (SELECT 1 FROM outbox ob WHERE ob.aggregate_id = o.id AND ob.topic IN (${topics}) AND ob.status IN ('PENDING','IN_FLIGHT','UNKNOWN','DEAD'))`;

/** What "the answer is in" means per type, read from our own rows; each also needs its effect to be finished. */
const CLEARED: Readonly<Record<string, string>> = {
  PAYMENT_UNKNOWN: "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status IN ('CAPTURED','VOIDED'))",
  REFUND_UNKNOWN: `NOT EXISTS (SELECT 1 FROM refunds r WHERE r.order_id = o.id AND r.status IN ('APPROVED','SUBMITTED','UNKNOWN')) AND NOT ${STUCK("'payment.refund','appfee.refund','order.cancel_approved'")}`,
  POS_UNKNOWN: "o.pos_status IN ('SUBMITTED','CONFIRMED')",
  DELIVERY_UNKNOWN: `NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.order_id = o.id AND d.status = 'UNKNOWN') AND NOT ${STUCK("'delivery.create','delivery.cancel'")}`,
  DELIVERY_NO_COURIER: `o.fulfillment_status IN ${ENDED} OR EXISTS (SELECT 1 FROM deliveries d WHERE d.order_id = o.id AND d.status IN ('ASSIGNED','AT_PICKUP','PICKED_UP','AT_DROPOFF','DELIVERED'))`,
  DISPUTE_OPENED: "EXISTS (SELECT 1 FROM disputes d WHERE d.order_id = o.id) AND NOT EXISTS (SELECT 1 FROM disputes d WHERE d.order_id = o.id AND d.status NOT IN ('won','warning_closed'))",
  // The person decided by ending the order or giving all the money back (EC-243).
  SAFETY_STOP: `o.fulfillment_status IN ${ENDED} OR o.refund_status = 'FULL'`,
  LATE_ORDER: `o.fulfillment_status IN ${ENDED} OR (o.fulfillment_type = 'PICKUP' AND o.fulfillment_status = 'READY')`,
};

async function close(tx: PoolClient, type: string, cleared: string, now: Date): Promise<number> {
  const { rows } = await tx.query<{ id: string; order_id: string }>(
    `SELECT x.id, x.order_id FROM orders o JOIN order_exceptions x ON x.order_id = o.id
     WHERE x.type = $1 AND x.status <> 'RESOLVED' AND (${cleared}) ORDER BY x.created_at LIMIT 100 FOR UPDATE OF o SKIP LOCKED`, [type]);
  let n = 0;
  for (const x of rows) {
    const done = await tx.query(
      `UPDATE order_exceptions SET status = 'RESOLVED', resolution_code = 'AUTO_CLEARED', resolved_at = $2, resolved_by_kind = 'SYSTEM', version = version + 1
       WHERE id = $1 AND status <> 'RESOLVED'`, [x.id, now]);
    n += done.rowCount ?? 0;
    await tx.query(
      `UPDATE orders SET exception_status = 'CLEAR', version = version + 1 WHERE id = $1 AND exception_status = 'OPEN'
         AND NOT EXISTS (SELECT 1 FROM order_exceptions WHERE order_id = $1 AND status <> 'RESOLVED')`, [x.order_id]);
  }
  return n;
}

/** Reads the provider again for open payment questions; never sends a new capture or void (AGENTS §5). */
async function askAgain(deps: SystemPaymentsDeps): Promise<number> {
  const { rows } = await deps.pool.query<{ order_id: string }>(
    `SELECT DISTINCT x.order_id FROM order_exceptions x JOIN payments p ON p.order_id = x.order_id
     WHERE x.type = 'PAYMENT_UNKNOWN' AND x.status <> 'RESOLVED' AND p.status IN ('CAPTURE_PENDING','VOID_PENDING','UNKNOWN','AUTHORIZED') LIMIT $1`, [REQUERY_LIMIT]);
  let failed = 0;
  for (const r of rows) {
    try { await requeryPayment(deps, r.order_id); } catch (error) {
      if (!asProviderError(error)) throw error;
      failed++;
    }
  }
  return failed;
}

export async function closeClearedExceptions(deps: SystemPaymentsDeps): Promise<SweepReport> {
  const failed = await askAgain(deps);
  const now = deps.clock.now();
  let changed = 0;
  for (const [type, cleared] of Object.entries(CLEARED)) changed += await inSystemTx(deps.pool, (tx) => close(tx, type, cleared, now));
  return { checked: changed, changed, failed };
}
