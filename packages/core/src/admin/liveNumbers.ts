// Live numbers (09 §11): orders and deliveries under way, open problems, what is switched off, and stores that need a call.
// Counts only. Outside production test orders count too, or a demo would show nothing.
import type { LiveNumbers } from "@maple/contracts";
import type { PoolClient } from "pg";
import { countsTestOrders } from "../figures/index.ts";
import { inSystemTx, serviceDay } from "../payments/index.ts";
import { allowRoles, type AdminActor, type AdminDeps } from "./adminAccess.ts";

const RUNNING = "('PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY')";
const PILOT_ZONE = "America/Toronto"; // one day for the whole console, the pilot city's

async function stages(tx: PoolClient, tests: boolean): Promise<LiveNumbers["stages"]> {
  const { rows } = await tx.query<{ s: keyof LiveNumbers["stages"]; n: number }>(
    `SELECT fulfillment_status AS s, count(*)::int AS n FROM orders WHERE fulfillment_status IN ${RUNNING} AND (livemode OR $1) GROUP BY 1`, [tests]);
  const out = { PLACED: 0, ACCEPTED: 0, PREPARING: 0, READY: 0, OUT_FOR_DELIVERY: 0 };
  for (const r of rows) out[r.s] = r.n;
  return out;
}

async function deliveries(tx: PoolClient, tests: boolean, now: Date): Promise<LiveNumbers["deliveries"]> {
  const { rows } = await tx.query<LiveNumbers["deliveries"]>(
    `SELECT count(*)::int AS open, count(*) FILTER (WHERE o.promised_dropoff_at < $2)::int AS late,
       count(*) FILTER (WHERE EXISTS (SELECT 1 FROM order_exceptions x WHERE x.order_id = o.id AND x.type = 'DELIVERY_NO_COURIER' AND x.status <> 'RESOLVED'))::int AS no_courier
     FROM orders o WHERE o.fulfillment_type = 'DELIVERY' AND o.fulfillment_status IN ${RUNNING} AND (o.livemode OR $1)`, [tests, now]);
  return rows[0] ?? { open: 0, no_courier: 0, late: 0 };
}

/** Stores with work now, or with a missed order in the last two hours; the ones that need a call come first. */
async function stores(tx: PoolClient, tests: boolean, now: Date): Promise<LiveNumbers["stores"]> {
  const { rows } = await tx.query<LiveNumbers["stores"][number]>(
    `SELECT s.id, s.name, s.city, count(*) FILTER (WHERE o.fulfillment_status IN ${RUNNING})::int AS in_flight, count(*) FILTER (WHERE o.fulfillment_status = 'PLACED')::int AS waiting,
       count(*) FILTER (WHERE o.fulfillment_status IN ${RUNNING} AND COALESCE(o.promised_dropoff_at, o.promised_ready_at) < $2)::int AS late,
       (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM o.accepted_at - o.placed_at)) FILTER (WHERE o.accepted_at IS NOT NULL AND o.placed_at > $2::timestamptz - interval '2 hours'))::int AS accept_seconds,
       count(*) FILTER (WHERE o.fulfillment_status = 'EXPIRED' AND o.placed_at > $2::timestamptz - interval '2 hours')::int AS missed,
       EXISTS (SELECT 1 FROM merchant_devices d WHERE d.store_id = s.id AND d.revoked_at IS NULL AND d.last_heartbeat_at > $2::timestamptz - interval '90 seconds') AS watching
     FROM stores s JOIN orders o ON o.store_id = s.id AND (o.livemode OR $1) AND (o.fulfillment_status IN ${RUNNING} OR o.placed_at > $2::timestamptz - interval '2 hours')
     GROUP BY s.id ORDER BY missed DESC, late DESC, waiting DESC, in_flight DESC, s.name LIMIT 100`, [tests, now]);
  return rows;
}

async function channels(tx: PoolClient, tests: boolean, from: Date): Promise<LiveNumbers["channels"]> {
  const { rows } = await tx.query<LiveNumbers["channels"][number]>(
    `SELECT c.channel, count(*)::int AS carts, count(k.id)::int AS checkouts, count(o.id)::int AS orders
       FROM carts c LEFT JOIN checkouts k ON k.cart_id = c.id LEFT JOIN orders o ON o.cart_id = c.id AND (o.livemode OR $1)
      WHERE c.created_at >= $2 GROUP BY c.channel ORDER BY orders DESC, carts DESC, c.channel LIMIT 10`, [tests, from]);
  return rows;
}

export async function readLiveNumbers(deps: AdminDeps & { readonly env: string }, actor: AdminActor): Promise<LiveNumbers> {
  allowRoles(actor, ["SUPPORT", "OPS", "FINANCE", "ADMIN"]);
  const now = deps.clock.now();
  const tests = countsTestOrders(deps.env);
  return inSystemTx(deps.pool, async (tx) => {
    const exceptions = await tx.query<LiveNumbers["exceptions"][number]>(
      `SELECT type, count(*)::int AS open, count(*) FILTER (WHERE sla_due_at < $1)::int AS overdue FROM order_exceptions WHERE status <> 'RESOLVED'
        GROUP BY type ORDER BY min(severity), count(*) DESC LIMIT 30`, [now]);
    const off = await tx.query<LiveNumbers["switches_off"][number]>(
      `SELECT c.key, CASE WHEN c.scope_kind = 'GLOBAL' THEN '*' ELSE COALESCE(s.name, c.scope_value) END AS scope
         FROM capabilities c LEFT JOIN stores s ON c.scope_kind = 'STORE' AND s.id::text = c.scope_value WHERE NOT c.enabled ORDER BY c.scope_kind, c.key LIMIT 100`);
    return {
      server_time: now.toISOString(), stages: await stages(tx, tests), deliveries: await deliveries(tx, tests, now), exceptions: exceptions.rows,
      switches_off: off.rows, stores: await stores(tx, tests, now), channels: await channels(tx, tests, serviceDay(now, PILOT_ZONE)[0]),
    };
  });
}
