// 08 §3: the third missed (expired) order of a store's day pauses the store for 30 minutes (pause_reason
// MISSED_ORDERS) and texts the owner. Runs in the accept-timeout transaction, so it sees that expiry.
import { endOfServiceDay } from "@maple/domain";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";

export const MISSED_ORDERS_TO_PAUSE = 3;
export const MISSED_ORDERS_PAUSE_MS = 30 * 60_000;

/** The store's service day (ends 04:00 local). A DST night is an hour off at worst, which only widens the window. */
export function serviceDay(now: Date, timezone: string): [Date, Date] {
  const end = endOfServiceDay(now, timezone);
  return [new Date(end.getTime() - 24 * 60 * 60_000), end];
}

export async function pauseAfterMissedOrders(tx: PoolClient, orderId: string, now: Date): Promise<boolean> {
  const { rows } = await tx.query<{ id: string; status: string; timezone: string }>(
    "SELECT s.id, s.status, s.timezone FROM stores s JOIN orders o ON o.store_id = s.id WHERE o.id = $1 FOR UPDATE OF s", [orderId]);
  const store = rows[0];
  if (!store || store.status !== "LIVE") return false;
  const missed = await tx.query<{ n: string }>(
    "SELECT count(*) AS n FROM orders WHERE store_id = $1 AND fulfillment_status = 'EXPIRED' AND placed_at >= $2 AND placed_at < $3",
    [store.id, ...serviceDay(now, store.timezone)]);
  if (Number(missed.rows[0]?.n ?? 0) < MISSED_ORDERS_TO_PAUSE) return false;
  await tx.query("UPDATE stores SET status = 'PAUSED', pause_reason = 'MISSED_ORDERS', paused_until = $2, version = version + 1 WHERE id = $1",
    [store.id, new Date(now.getTime() + MISSED_ORDERS_PAUSE_MS)]);
  await enqueueEffect(tx, {
    topic: "merchant.notify", aggregateId: store.id, effectKey: `missed-pause:${store.id}:${now.toISOString().slice(0, 13)}`, availableAt: now,
    payload: { store_id: store.id, template: "store.auto_paused_missed_orders", channel: "SMS" },
  });
  return true;
}
