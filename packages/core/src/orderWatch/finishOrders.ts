// Orders that end by themselves: a pickup nobody collected an hour after it was ready (DLV-003, EC-142: no refund by
// itself, the restaurant may give one) and a delivery half an hour after the door (01 §4.1). Every finished order then
// gets its lateness once (05 §7.3).
import { classifyLateness, transitionOrder, type OrderStatus } from "@maple/domain";
import type { PoolClient } from "pg";
import { addOrderEvent, inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

type Deps = Pick<SystemPaymentsDeps, "pool" | "clock" | "logger">;
export const NO_SHOW_MS = 60 * 60_000;
export const DELIVERED_DONE_MS = 30 * 60_000;
const BATCH = 200;

interface Due { id: string; fulfillment_status: OrderStatus; fulfillment_type: "PICKUP" | "DELIVERY" }

async function finish(tx: PoolClient, o: Due, now: Date): Promise<void> {
  transitionOrder({ from: o.fulfillment_status, to: "COMPLETED", actor: "SYSTEM", fulfillment: o.fulfillment_type, now, acceptDeadlineAt: now, paymentAuthorized: true });
  await tx.query("UPDATE orders SET fulfillment_status = 'COMPLETED', completed_at = $2, version = version + 1 WHERE id = $1", [o.id, now]);
  const noShow = o.fulfillment_type === "PICKUP";
  await addOrderEvent(tx, { orderId: o.id, type: noShow ? "order.no_show" : "order.completed", dimension: "FULFILLMENT", from: o.fulfillment_status, to: "COMPLETED", now });
}

export async function finishOrders(deps: Deps): Promise<SweepReport> {
  const now = deps.clock.now();
  const changed = await inSystemTx(deps.pool, async (tx) => {
    // EC-243: food held back by a stop was not "not collected". Staff decide about it before the stop is lifted; for what they
    // let go on, the customer's hour starts at the lift, not when the food was first ready.
    // SKIP LOCKED: an order someone is working on right now waits for the next minute.
    const { rows } = await tx.query<Due>(
      `SELECT id, fulfillment_status, fulfillment_type FROM orders
       WHERE (fulfillment_type = 'PICKUP' AND fulfillment_status = 'READY' AND NOT store_safety_stopped(store_id)
              AND GREATEST(ready_at, (SELECT max(i.closed_at) FROM safety_incidents i WHERE i.store_id = orders.store_id)) < $1)
          OR (fulfillment_type = 'DELIVERY' AND fulfillment_status = 'DELIVERED' AND delivered_at < $2)
       ORDER BY placed_at LIMIT $3 FOR UPDATE SKIP LOCKED`, [new Date(now.getTime() - NO_SHOW_MS), new Date(now.getTime() - DELIVERED_DONE_MS), BATCH]);
    for (const o of rows) await finish(tx, o, now);
    return rows.length;
  });
  await rateLateness(deps);
  return { checked: changed, changed, failed: 0 };
}

interface Finished {
  id: string; fulfillment_type: "PICKUP" | "DELIVERY"; delivery_mode: string | null; promised_ready_at: Date | null; ready_at: Date | null;
  promised_dropoff_at: Date | null; delivered_at: Date | null; arrived_pickup_at: Date | null; picked_up_at: Date | null;
}

async function rateLateness(deps: Deps): Promise<void> {
  await inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<Finished>(
      `SELECT o.id, o.fulfillment_type, o.delivery_mode, o.promised_ready_at, o.ready_at, o.promised_dropoff_at, o.delivered_at, d.arrived_pickup_at, d.picked_up_at
       FROM orders o LEFT JOIN LATERAL (SELECT arrived_pickup_at, picked_up_at FROM deliveries WHERE order_id = o.id ORDER BY attempt DESC LIMIT 1) d ON true
       WHERE o.fulfillment_status = 'COMPLETED' AND o.late_minutes IS NULL AND o.late_attribution IS NULL
       LIMIT $1 FOR UPDATE OF o SKIP LOCKED`, [BATCH]);
    for (const o of rows) {
      const late = classifyLateness({
        fulfillment: o.fulfillment_type, ownDriver: o.delivery_mode === "MERCHANT_DRIVERS", promisedReadyAt: o.promised_ready_at, readyAt: o.ready_at,
        promisedDropoffAt: o.promised_dropoff_at, arrivedPickupAt: o.arrived_pickup_at, pickedUpAt: o.picked_up_at, deliveredAt: o.delivered_at,
      });
      await tx.query("UPDATE orders SET late_minutes = $2, late_attribution = $3, version = version + 1 WHERE id = $1", [o.id, late.minutes, late.attribution]);
    }
  });
}
