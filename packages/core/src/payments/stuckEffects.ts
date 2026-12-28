// Turns stuck money and POS effects into exceptions for ops (09 §4). An effect is stuck when the outbox gave up (DEAD),
// lost its outcome (UNKNOWN), or kept retrying for 10 minutes. One exception per order and type (unique index); an
// outbox row that already raised one is not raised again after ops resolves it.
import { inSystemTx, openException, type SystemPaymentsDeps } from "./systemDeps.ts";
import type { SweepReport } from "./reconcile.ts";
import { raiseStuckReleases } from "./releaseHold.ts";

const TYPE_BY_TOPIC: Readonly<Record<string, { type: string; severity: "P1" | "P2"; slaMinutes: number }>> = {
  "payment.capture": { type: "PAYMENT_UNKNOWN", severity: "P1", slaMinutes: 15 },
  "payment.void": { type: "PAYMENT_UNKNOWN", severity: "P1", slaMinutes: 15 },
  "payment.refund": { type: "REFUND_UNKNOWN", severity: "P2", slaMinutes: 60 },
  "appfee.refund": { type: "REFUND_UNKNOWN", severity: "P2", slaMinutes: 60 },
  "pos.submit": { type: "POS_UNKNOWN", severity: "P1", slaMinutes: 10 },
  // EC-163: the restaurant approved a cancel but the refund could not start (capture never settled): money owed back.
  "order.pickup_instead": { type: "REFUND_UNKNOWN", severity: "P1", slaMinutes: 15 },
  "order.cancel_approved": { type: "REFUND_UNKNOWN", severity: "P1", slaMinutes: 15 },
  "delivery.create": { type: "DELIVERY_UNKNOWN", severity: "P1", slaMinutes: 10 }, // 05 §4.4
  "delivery.cancel": { type: "DELIVERY_UNKNOWN", severity: "P1", slaMinutes: 10 }, // a courier may still come for a canceled order
};

export async function raiseStuckEffects(deps: SystemPaymentsDeps): Promise<SweepReport> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<{ id: string; topic: string; order_id: string; store_id: string; status: string }>(
    `SELECT ob.id::text, ob.topic, o.id AS order_id, o.store_id, ob.status
     FROM outbox ob JOIN orders o ON o.id = ob.aggregate_id
     WHERE ob.topic = ANY($1)
       AND (ob.status IN ('DEAD','UNKNOWN') OR (ob.status = 'PENDING' AND ob.attempts >= 4 AND ob.created_at < $2))
       AND NOT EXISTS (SELECT 1 FROM order_exceptions x WHERE x.order_id = o.id AND x.details ? 'outbox_id' AND x.details->>'outbox_id' = ob.id::text)
     LIMIT 100`,
    [Object.keys(TYPE_BY_TOPIC), new Date(now.getTime() - 10 * 60_000)]);
  let changed = await raiseStuckReleases(deps);
  for (const r of rows) {
    const kind = TYPE_BY_TOPIC[r.topic];
    if (!kind) continue;
    await inSystemTx(deps.pool, (tx) => openException(tx, {
      orderId: r.order_id, storeId: r.store_id, type: kind.type, severity: kind.severity, slaMinutes: kind.slaMinutes,
      details: { outbox_id: r.id, topic: r.topic, outbox_status: r.status }, now,
    }));
    changed++;
  }
  return { checked: rows.length, changed, failed: 0 };
}
