// store.stop_orders {store_id, incident_id}: what a stop does to the orders already there (EC-243). Each order is its own
// short transaction, order first and store second, like every other writer. Not accepted yet → canceled, hold released.
// Being made or ready → a person decides, because the food exists and the money was taken. Picked up → carries on.
import { type OrderStatus } from "@maple/domain";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { cancelForStop, inSystemTx, openException, safetyStopped, type SystemPaymentsDeps, type WaitingOrder } from "../payments/index.ts";

const HERE: readonly OrderStatus[] = ["PLACED", "ACCEPTED", "PREPARING", "READY"];

async function stopOne(deps: SystemPaymentsDeps, orderId: string, storeId: string): Promise<void> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    const o = (await tx.query<WaitingOrder>(
      "SELECT id, fulfillment_status, fulfillment_type, accept_deadline_at, payment_status FROM orders WHERE id = $1 FOR UPDATE", [orderId])).rows[0];
    if (!o || !HERE.includes(o.fulfillment_status) || !(await safetyStopped(tx, storeId))) return; // it moved on, or the stop is over
    if (o.fulfillment_status === "PLACED") return cancelForStop(tx, o, now);
    await openException(tx, { orderId, storeId, type: "SAFETY_STOP", severity: "P0", slaMinutes: 10, details: { reason: "order_in_kitchen", status: o.fulfillment_status, fulfillment: o.fulfillment_type }, now });
  });
}

export async function stopStoreOrders(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const storeId = String(row.payload["store_id"]);
  const { rows } = await deps.pool.query<{ id: string }>(
    "SELECT id FROM orders WHERE store_id = $1 AND fulfillment_status = ANY($2::text[]) ORDER BY placed_at", [storeId, HERE]);
  for (const o of rows) await stopOne(deps, o.id, storeId);
  return { kind: "DONE" };
}
