// The restaurant's day so far (08 §3), next to the same weekday last week up to the same time. STAFF see counts and
// times; money is for MANAGER and up (08 §2: finance).
import { AppError, RATINGS_TO_SHOW, type TodayFigures } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { ClientBase } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import type { Clock } from "@maple/domain";
import type { Pool } from "pg";
import { serviceDay } from "../payments/index.ts";
import { IN_SCOPE, netOf, readTotals, scopeParams, type FiguresScope } from "./totals.ts";

export interface FiguresDeps { readonly pool: Pool; readonly clock: Clock; readonly env: string }
/** Outside production every order is a test order, so a demo store still has figures. */
export const countsTestOrders = (env: string): boolean => env !== "production";

const WEEK_MS = 7 * 24 * 60 * 60_000;

export async function timezoneOf(tx: ClientBase, storeId: string): Promise<string> {
  const { rows } = await tx.query<{ timezone: string }>("SELECT timezone FROM stores WHERE id = $1", [storeId]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Store not found");
  return rows[0].timezone;
}

async function perHour(tx: ClientBase, scope: FiguresScope, tz: string, now: Date): Promise<TodayFigures["per_hour"]> {
  const { rows } = await tx.query<{ hour: number; orders: number }>(
    `WITH placed AS (SELECT date_trunc('hour', o.placed_at AT TIME ZONE $5) AS h FROM orders o WHERE ${IN_SCOPE})
     SELECT extract(hour FROM s)::int AS hour, (SELECT count(*) FROM placed WHERE h = s)::int AS orders
     FROM generate_series((SELECT min(h) FROM placed), date_trunc('hour', $6::timestamptz AT TIME ZONE $5), interval '1 hour') s ORDER BY s LIMIT 25`, [...scopeParams(scope), tz, now]);
  return rows;
}

async function channels(tx: ClientBase, scope: FiguresScope): Promise<TodayFigures["channels"]> {
  const { rows } = await tx.query<TodayFigures["channels"]>(
    `SELECT count(*) FILTER (WHERE o.channel = 'CHATGPT')::int AS chatgpt, count(*) FILTER (WHERE o.channel = 'CLAUDE')::int AS claude,
       count(*) FILTER (WHERE o.channel IN ('WEB','APP'))::int AS web, count(*) FILTER (WHERE o.channel NOT IN ('CHATGPT','CLAUDE','WEB','APP'))::int AS other
     FROM orders o WHERE ${IN_SCOPE}`, [...scopeParams(scope)]);
  return rows[0] ?? { chatgpt: 0, claude: 0, web: 0, other: 0 };
}

async function lists(tx: ClientBase, scope: FiguresScope): Promise<Pick<TodayFigures, "accept_times" | "top_items" | "missed">> {
  const times = await tx.query<{ code: string; seconds: number }>(
    `SELECT o.short_code AS code, greatest(0, extract(epoch FROM o.accepted_at - o.placed_at))::int AS seconds FROM orders o
     WHERE ${IN_SCOPE} AND o.accepted_at IS NOT NULL ORDER BY o.placed_at DESC LIMIT 60`, [...scopeParams(scope)]);
  const items = await tx.query<{ name: string; quantity: number }>(
    `SELECT max(i.name) AS name, sum(i.quantity - COALESCE(m.quantity, 0))::int AS quantity FROM orders o JOIN order_items i ON i.order_id = o.id
       LEFT JOIN order_item_removals m ON m.order_item_id = i.id
     WHERE ${IN_SCOPE} AND o.accepted_at IS NOT NULL GROUP BY i.stable_key HAVING sum(i.quantity - COALESCE(m.quantity, 0)) > 0
     ORDER BY quantity DESC, name LIMIT 5`, [...scopeParams(scope)]);
  const missed = await tx.query<{ code: string; status: string; at: Date }>(
    `SELECT o.short_code AS code, o.fulfillment_status AS status, COALESCE(o.canceled_at, o.accept_deadline_at) AS at FROM orders o
     WHERE ${IN_SCOPE} AND o.fulfillment_status IN ('EXPIRED','REJECTED') ORDER BY at DESC LIMIT 20`, [...scopeParams(scope)]);
  return {
    accept_times: times.rows, top_items: items.rows,
    missed: missed.rows.map((m) => ({ code: m.code, reason: m.status === "EXPIRED" ? "MISSED" as const : "REJECTED" as const, at: m.at.toISOString() })),
  };
}

async function rating(tx: ClientBase, storeId: string): Promise<TodayFigures["rating"]> {
  const { rows } = await tx.query<{ average: number | null; count: number }>("SELECT rating_avg::float8 AS average, rating_count AS count FROM stores WHERE id = $1", [storeId]);
  const r = rows[0];
  return r && r.average !== null && r.count >= RATINGS_TO_SHOW ? { average: r.average, count: r.count } : null;
}

export async function readTodayFigures(deps: FiguresDeps, actor: MerchantActor, storeId: string): Promise<TodayFigures> {
  requireRole(actor, storeId, "STAFF");
  const mayMoney = actor.roleFor(storeId) !== "STAFF";
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const tz = await timezoneOf(tx, storeId);
    const testOrders = countsTestOrders(deps.env);
    const today: FiguresScope = { storeId, from: serviceDay(now, tz)[0], to: new Date(now.getTime() + 1), testOrders };
    const then = new Date(now.getTime() - WEEK_MS);
    const before: FiguresScope = { storeId, from: serviceDay(then, tz)[0], to: then, testOrders };
    const [a, b] = [await readTotals(tx, today), await readTotals(tx, before)];
    const hours = Math.max(1, (before.to.getTime() - before.from.getTime()) / 3_600_000);
    const lastWeekHours = b.orders === 0 ? [] : await perHour(tx, before, tz, then);
    const money = (v: bigint) => (mayMoney ? Number(v) : null);
    return {
      now: { orders: a.orders, food_cents: money(a.food), net_cents: money(netOf(a)), refunds_cents: money(a.refunded), refunds: a.refundedOrders, accept_seconds: a.acceptSeconds, accepted: a.accepted, decided: a.decided },
      last_week: { orders: b.orders, food_cents: money(b.food), net_cents: money(netOf(b)), refunds: b.refundedOrders, accept_seconds: b.acceptSeconds },
      per_hour: a.orders === 0 ? [] : await perHour(tx, today, tz, now),
      last_week_per_hour: Math.round((b.orders / (lastWeekHours.length || hours)) * 10) / 10,
      channels: await channels(tx, today), ...await lists(tx, today), rating: await rating(tx, storeId),
    };
  });
}
