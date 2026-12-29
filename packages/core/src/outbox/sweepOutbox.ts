// Worker: forgets old news. Only messages, timers and handled events, half a year after they were done. Rows about money, tills
// and couriers stay: later steps and the records read them. The effect key goes with the row, which is safe after that time.
import type { Pool } from "pg";
import type { OutboxTopic } from "./enqueueEffect.ts";

const KEEP_DAYS = 180;
const EVENT_DAYS = 90; // Stripe, Uber and DoorDash send again for days, never for months
const BATCH = 5_000;
const NEWS: readonly OutboxTopic[] = [
  "notify.send", "merchant.notify", "customer.receipt", "driver.notify", "webhook.process", "webhook.conflict_check", "order.deadline_timer", "order.unwatched", "order.call_store", "order.auto_accept", "support.case", "duty.alert",
];

export async function sweepOutbox(deps: { readonly pool: Pick<Pool, "query">; readonly clock: { now(): Date } }): Promise<number> {
  const before = (days: number) => new Date(deps.clock.now().getTime() - days * 86_400_000);
  const rows = await deps.pool.query(
    "DELETE FROM outbox WHERE id = ANY (ARRAY(SELECT id FROM outbox WHERE status = 'DONE' AND created_at < $1 AND topic = ANY ($2) ORDER BY created_at LIMIT $3))", [before(KEEP_DAYS), NEWS, BATCH]);
  // Square's and Deliverect's events stay: the newest menu message is read again when a link changes (pos/pushedMenu.ts).
  const events = await deps.pool.query(
    `DELETE FROM inbound_webhooks WHERE id = ANY (ARRAY(SELECT id FROM inbound_webhooks WHERE processed_at IS NOT NULL AND received_at < $1
       AND provider NOT IN ('square', 'deliverect') ORDER BY received_at LIMIT $2))`, [before(EVENT_DAYS), BATCH]);
  return (rows.rowCount ?? 0) + (events.rowCount ?? 0);
}
