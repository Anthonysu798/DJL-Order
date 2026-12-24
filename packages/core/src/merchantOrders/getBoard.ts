// Board snapshot (08 §10 GET /v1/merchant/orders): live orders oldest first (the next to act on is on top), today's
// history, or today's missed orders, for one store or for every store the person works at (MRC-018). The SSE stream
// sends ids only; the board re-reads this snapshot to resync.
import type { BoardEvent, BoardOrder, BoardResponse, BoardStore } from "@maple/contracts";
import { withActor } from "@maple/db";
import { AppError } from "@maple/contracts";
import type { PoolClient } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import { serviceDay } from "../payments/index.ts";
import { boardOrders, LIVE_STATUSES } from "./boardRows.ts";
import type { BoardDeps } from "./orderAction.ts";
import { tillCancels } from "./tillCancels.ts";

export type BoardView = "live" | "today" | "missed";

const WHERE: Readonly<Record<BoardView, string>> = {
  // Orders waiting for an answer first, then the newest: a long tail nobody marked as done must never push a new order off.
  live: `o.store_id = $1 AND o.fulfillment_status = ANY($2::text[]) ORDER BY (o.fulfillment_status = 'PLACED') DESC, o.placed_at DESC`,
  today: `o.store_id = $1 AND o.placed_at >= $3 AND o.placed_at < $4 AND NOT (o.fulfillment_status = ANY($2::text[])) ORDER BY o.placed_at DESC`,
  missed: `o.store_id = $1 AND o.placed_at >= $3 AND o.placed_at < $4 AND o.fulfillment_status = 'EXPIRED' AND $2::text[] IS NOT NULL ORDER BY o.placed_at DESC`,
};
const MAX_ORDERS = 200;
const MAX_STORES = 50;

interface StoreBoard { readonly orders: BoardOrder[]; readonly done: number; readonly doneCents: bigint; readonly missed: number; readonly lastEvent: string }

/** The stores on this board. Live stores are readable by anyone, so the person's own role decides, not the row. */
async function boardStores(tx: PoolClient, actor: MerchantActor, storeId: string | null, now: Date): Promise<BoardStore[]> {
  const { rows } = await tx.query<{ id: string; name: string; timezone: string; prep: number; busy: number }>(
    `SELECT id, name, timezone, prep_time_minutes AS prep, CASE WHEN busy_until IS NULL OR busy_until > $3 THEN busy_extra_minutes ELSE 0 END AS busy
     FROM stores WHERE ($1::uuid IS NULL AND merchant_id = ANY($2::uuid[]) AND status <> 'RETIRED') OR id = $1 ORDER BY name, id`, [storeId, actor.merchantIds, now]);
  return rows.flatMap((s) => {
    const role = actor.roleFor(s.id);
    return role ? [{ store_id: s.id, name: s.name, timezone: s.timezone, role, prep_time_minutes: s.prep, busy_extra_minutes: s.busy }] : [];
  }).slice(0, MAX_STORES);
}

async function storeBoard(tx: PoolClient, store: BoardStore, view: BoardView, now: Date): Promise<StoreBoard> {
  const [from, to] = serviceDay(now, store.timezone);
  const orders = await boardOrders(tx, WHERE[view], view === "live" ? [store.store_id, LIVE_STATUSES] : [store.store_id, LIVE_STATUSES, from, to], MAX_ORDERS);
  if (view === "live") orders.sort((a, b) => a.placed_at.localeCompare(b.placed_at));
  const totals = await tx.query<{ done: string; done_cents: string; missed: string; last_event: string | null }>(
    `SELECT count(*) FILTER (WHERE fulfillment_status IN ('COMPLETED','DELIVERED')) AS done,
       COALESCE(sum(total_cents) FILTER (WHERE fulfillment_status IN ('COMPLETED','DELIVERED')), 0) AS done_cents,
       count(*) FILTER (WHERE fulfillment_status = 'EXPIRED') AS missed,
       (SELECT max(e.id) FROM order_events e JOIN orders x ON x.id = e.order_id WHERE x.store_id = $1) AS last_event
     FROM orders WHERE store_id = $1 AND placed_at >= $2 AND placed_at < $3`, [store.store_id, from, to]);
  const t = totals.rows[0];
  return { orders, done: Number(t?.done ?? 0), doneCents: BigInt(t?.done_cents ?? 0), missed: Number(t?.missed ?? 0), lastEvent: t?.last_event ?? "0" };
}

export async function getBoard(deps: BoardDeps, actor: MerchantActor, input: { storeId: string | null; view: BoardView }): Promise<BoardResponse> {
  if (input.storeId) requireRole(actor, input.storeId, "STAFF");
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const stores = await boardStores(tx, actor, input.storeId, now);
    if (stores.length === 0) throw new AppError("NOT_FOUND", "Store not found");
    const boards: StoreBoard[] = [];
    for (const s of stores) boards.push(await storeBoard(tx, s, input.view, now));
    const direction = input.view === "live" ? 1 : -1;
    const orders = boards.flatMap((b) => b.orders).sort((a, b) => direction * (Date.parse(a.placed_at) - Date.parse(b.placed_at))).slice(0, MAX_ORDERS);
    return {
      orders, stores,
      completed_today: { count: boards.reduce((n, b) => n + b.done, 0), total_cents: Number(boards.reduce((n, b) => n + b.doneCents, 0n)) },
      missed_today: boards.reduce((n, b) => n + b.missed, 0),
      cancel_at_till: await tillCancels(tx, stores.map((s) => s.store_id), now),
      last_event_id: boards.reduce((max, b) => (BigInt(b.lastEvent) > BigInt(max) ? b.lastEvent : max), "0"), server_time: now.toISOString(),
    };
  });
}

const EVENT_TYPE: Readonly<Record<string, BoardEvent["type"]>> = {
  "order.placed": "order.placed", "order.canceled": "order.canceled", "order.expired": "order.canceled", "order.rejected": "order.canceled",
};

/** Timeline rows after `afterId` for one store, or for all of the person's stores (SSE tail, 08 §4.6). Ids and types only. */
export async function storeEventsSince(deps: BoardDeps, actor: MerchantActor, storeId: string | null, afterId: string): Promise<BoardEvent[]> {
  if (storeId) requireRole(actor, storeId, "STAFF");
  const after = /^\d{1,18}$/.test(afterId) ? afterId : "0";
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const stores = storeId ? [storeId] : (await boardStores(tx, actor, null, deps.clock.now())).map((s) => s.store_id);
    if (stores.length === 0) throw new AppError("NOT_FOUND", "Store not found");
    const { rows } = await tx.query<{ id: string; type: string; order_id: string; occurred_at: Date }>(
      `SELECT e.id, e.type, e.order_id, e.occurred_at FROM order_events e JOIN orders o ON o.id = e.order_id
       WHERE o.store_id = ANY($1::uuid[]) AND e.id > $2 ORDER BY e.id ASC LIMIT 100`, [stores, after]);
    return rows.map((r) => ({ id: r.id, type: EVENT_TYPE[r.type] ?? "order.updated", order_id: r.order_id, at: r.occurred_at.toISOString() }));
  });
}
