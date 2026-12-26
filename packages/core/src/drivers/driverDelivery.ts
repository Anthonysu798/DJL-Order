// Opens one delivery for the holder of its link (DLV-016). The link proves exactly one delivery: the lookup function
// answers for that row only, then everything runs as that restaurant with the order row locked, and the link is checked
// again under the lock, so a reassignment that lands in between wins.
import { AppError } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { Clock, OrderStatus } from "@maple/domain";
import type { Pool, PoolClient } from "pg";
import { driverTokenHash, isDriverToken } from "./driverToken.ts";

export interface DriverDeps { readonly pool: Pool; readonly clock: Clock; readonly piiKey: Uint8Array }

export interface DriverRow {
  id: string; order_id: string; store_id: string; status: "ASSIGNED" | "PICKED_UP" | "AT_DROPOFF" | "DELIVERED" | "FAILED" | "RETURNED" | "CANCELED";
  order_status: OrderStatus; payment_status: string; short_code: string; customer_label: string; livemode: boolean;
  promised_ready_at: Date | null; promised_dropoff_at: Date | null; dropoff_code: string | null; dropoff_code_failures: number;
  store_name: string; store_phone: string; store_address: string; timezone: string; item_count: number; problems: string[];
}
export interface DriverContext { readonly tx: PoolClient; readonly d: DriverRow; readonly now: Date; readonly tokenHash: Buffer }

const gone = () => new AppError("NOT_FOUND", "This delivery link no longer works. Ask the restaurant for a new one.");

const SELECT = `SELECT d.id, d.order_id, o.store_id, d.status, o.fulfillment_status AS order_status, o.payment_status, o.short_code, o.customer_name_for_pickup AS customer_label,
    o.livemode, o.promised_ready_at, o.promised_dropoff_at, o.dropoff_code, o.dropoff_code_failures, s.name AS store_name, s.phone_e164 AS store_phone,
    concat_ws(', ', s.address_line1, s.city, s.postal_code) AS store_address, s.timezone,
    (SELECT COALESCE(sum(i.quantity - COALESCE(r.quantity, 0)), 0)::int FROM order_items i LEFT JOIN order_item_removals r ON r.order_item_id = i.id WHERE i.order_id = o.id) AS item_count,
    COALESCE((SELECT array_agg(DISTINCT e.data ->> 'kind') FROM delivery_events e WHERE e.delivery_id = d.id AND e.status = 'PROBLEM'), '{}') AS problems
  FROM deliveries d JOIN orders o ON o.id = d.order_id JOIN stores s ON s.id = o.store_id
  WHERE d.id = $1 AND d.driver_token_hash = $2 AND d.driver_token_expires_at > $3`;

export async function onDriverLink<T>(deps: DriverDeps, token: string | undefined, fn: (ctx: DriverContext) => Promise<T>): Promise<T> {
  if (!isDriverToken(token)) throw gone();
  const now = deps.clock.now();
  const tokenHash = driverTokenHash(token);
  const link = await withActor(deps.pool, { kind: "anonymous" }, async (tx) =>
    (await tx.query<{ delivery_id: string; order_id: string; merchant_id: string; store_id: string }>("SELECT * FROM driver_link($1, $2)", [tokenHash, now])).rows[0]);
  if (!link) throw gone();
  return withActor(deps.pool, { kind: "merchant_user", merchantIds: [link.merchant_id], storeLimits: { merchantIds: [link.merchant_id], storeIds: [link.store_id] }, actorKey: `driver:${link.delivery_id}` }, async (tx) => {
    await tx.query("SELECT 1 FROM orders WHERE id = $1 FOR UPDATE", [link.order_id]); // order row first, as everywhere
    const d = (await tx.query<DriverRow>(`${SELECT} FOR UPDATE OF d`, [link.delivery_id, tokenHash, now])).rows[0];
    if (!d) throw gone();
    return fn({ tx, d, now, tokenHash });
  });
}
