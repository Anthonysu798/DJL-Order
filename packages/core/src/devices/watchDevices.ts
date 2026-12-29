// Nobody is watching (08 §4.4, §4.7): a text when an order arrives and no screen is open (MRC-013, EC-088), and one
// text a day when a store has been open for ten minutes with no screen open at all (MRC-017). Runs in the worker.
import { DEVICE_OFFLINE_MS } from "@maple/contracts";
import { isOpenAt } from "@maple/domain";
import { enqueueEffect, type Outcome, type OutboxRow } from "../outbox/index.ts";
import { inSystemTx, serviceDay, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";
import { loadSchedule } from "../storeHours/index.ts";

type Deps = Pick<SystemPaymentsDeps, "pool" | "clock" | "logger">;
export const NO_DEVICE_MS = 10 * 60_000;

const RECEIVING = "EXISTS (SELECT 1 FROM merchant_devices d WHERE d.store_id = s.id AND d.revoked_at IS NULL AND d.last_heartbeat_at > $2)";

/** order.unwatched {order_id}, shortly after an order is placed. A till that takes orders itself needs no tablet. */
export async function alertUnwatchedOrder(deps: Deps, row: OutboxRow): Promise<Outcome> {
  const orderId = String(row.payload["order_id"]);
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query(
      `SELECT 1 FROM orders o JOIN stores s ON s.id = o.store_id
       WHERE o.id = $1 AND o.fulfillment_status = 'PLACED' AND s.order_source = 'DIRECT' AND NOT ${RECEIVING}`, [orderId, new Date(now.getTime() - DEVICE_OFFLINE_MS)]);
    if (rows.length === 0) return;
    await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: orderId, effectKey: `unwatched:${orderId}`, availableAt: now,
      payload: { order_id: orderId, template: "order.unwatched", channel: "SMS" } });
  });
  return { kind: "DONE" };
}

/** Every minute: LIVE stores open since at least ten minutes ago with no screen heard from in that time. */
export async function warnStoresWithoutDevice(deps: Deps): Promise<SweepReport> {
  const now = deps.clock.now();
  const since = new Date(now.getTime() - NO_DEVICE_MS);
  let changed = 0;
  const checked = await inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ id: string; timezone: string }>(
      `SELECT s.id, s.timezone FROM stores s WHERE s.status = 'LIVE' AND s.order_source = 'DIRECT' AND NOT s.review_only AND s.live_at < $2 AND $1::timestamptz IS NOT NULL AND NOT ${RECEIVING}`, [now, since]);
    for (const s of rows) {
      const schedule = await loadSchedule(tx, s.id, s.timezone);
      if (!isOpenAt(schedule, now, "PICKUP") || !isOpenAt(schedule, since, "PICKUP")) continue;
      const day = serviceDay(now, s.timezone)[0].toISOString().slice(0, 10);
      const queued = await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: s.id, effectKey: `no-device:${s.id}:${day}`, availableAt: now,
        payload: { store_id: s.id, template: "store.no_device", channel: "SMS" } });
      if (queued) changed += 1;
    }
    return rows.length;
  });
  return { checked, changed, failed: 0 };
}
