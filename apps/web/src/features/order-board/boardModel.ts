// Pure board rules (specs/08 §4.2): which lane an order rides, how a fresher copy replaces an older one, and the
// accept countdown. No money maths here: totals are the server's cents, only formatted on screen (AGENTS §5).
import type { BoardOrder, BoardStore } from "@maple/contracts";

export type Lane = "new" | "kitchen" | "ready";
export type BoardView = "live" | "today" | "missed";

/** One store's id, or every store the person works at (MRC-018). */
export const ALL_STORES = "all";
export type BoardScope = string;

export type BoardStores = ReadonlyMap<string, BoardStore>;
export const storesById = (stores: readonly BoardStore[] | undefined): BoardStores => new Map((stores ?? []).map((s) => [s.store_id, s]));

export const LANES: readonly Lane[] = ["new", "kitchen", "ready"];

const LANE_OF: Partial<Record<BoardOrder["status"], Lane>> = {
  PLACED: "new", ACCEPTED: "kitchen", PREPARING: "kitchen", READY: "ready", OUT_FOR_DELIVERY: "ready",
};

/** The live lane for an order, or null once it has left the board (completed, rejected, missed, canceled). */
export function laneOf(order: Pick<BoardOrder, "status">): Lane | null {
  return LANE_OF[order.status] ?? null;
}

export function byLane(orders: readonly BoardOrder[]): Record<Lane, BoardOrder[]> {
  const out: Record<Lane, BoardOrder[]> = { new: [], kitchen: [], ready: [] };
  for (const o of orders) {
    const lane = laneOf(o);
    if (lane) out[lane].push(o);
  }
  return out;
}

/**
 * Put the server's current copy of one order into the live list (409 ORDER_CHANGED or an action's response).
 * An older version never overwrites a newer one (SSE refetch and action replies can cross); an order that left
 * the live lanes is dropped.
 */
export function upsertLive(orders: readonly BoardOrder[], next: BoardOrder): BoardOrder[] {
  const at = orders.findIndex((o) => o.order_id === next.order_id);
  const current = at >= 0 ? orders[at] : undefined;
  if (current && current.version > next.version) return [...orders];
  if (laneOf(next) === null) return orders.filter((o) => o.order_id !== next.order_id);
  if (!current) return [...orders, next];
  return orders.map((o, i) => (i === at ? next : o));
}

const seen = (o: BoardOrder) => JSON.stringify({ ...o, version: 0, payment_status: "", pos_status: "" });
/** True when only the card charge or the till moved between two copies: nothing staff decided on is different. */
export const sameToStaff = (a: BoardOrder, b: BoardOrder): boolean => a.order_id === b.order_id && seen(a) === seen(b);

/** What a tap was about, without anything about the customer: kept with an offline tap to see if the order moved on. */
export const decidedOn = (o: BoardOrder): string => [o.status, o.promised_ready_at, o.prep_adjustments, o.total_cents, o.cancel_requested, o.delivery?.by, o.delivery?.step, o.delivery?.driver_id].join("|");

/** Last 60 s before the accept deadline: the countdown turns danger and the line bullet rings (docs/DESIGN.md). */
export const URGENT_MS = 60_000;

export interface Countdown { readonly leftMs: number; readonly urgent: boolean; readonly expired: boolean }

export function acceptCountdown(deadlineIso: string, nowMs: number): Countdown {
  const leftMs = Math.max(0, Date.parse(deadlineIso) - nowMs);
  return { leftMs, urgent: leftMs < URGENT_MS, expired: leftMs === 0 };
}

/** New orders in `orders` that were not waiting before: these chime and pulse once. */
export function arrivals(seen: ReadonlySet<string>, orders: readonly BoardOrder[]): string[] {
  return orders.filter((o) => o.status === "PLACED" && !seen.has(o.order_id)).map((o) => o.order_id);
}

/** An order nobody has accepted after a minute rings again, louder, every 15 s until someone acts (MRC-003, 08 §4.4). */
export const REMIND_AFTER_MS = 60_000;
export const REMIND_EVERY_MS = 15_000;

export function reminderDue(orders: readonly Pick<BoardOrder, "status" | "placed_at" | "accept_deadline_at">[], nowMs: number, lastRingMs: number): boolean {
  return nowMs - lastRingMs >= REMIND_EVERY_MS
    && orders.some((o) => o.status === "PLACED" && nowMs - Date.parse(o.placed_at) >= REMIND_AFTER_MS && nowMs < Date.parse(o.accept_deadline_at));
}

/** Prep chips (contracts PrepMinutes). The sheet pre-selects the first chip at or above store default + busy extra. */
export const PREP_CHOICES = [10, 15, 20, 30, 45] as const;
export type PrepMinutes = (typeof PREP_CHOICES)[number];

export function defaultPrep(storeDefault: number, busyExtra: number): PrepMinutes {
  const want = storeDefault + Math.max(0, busyExtra);
  return PREP_CHOICES.find((m) => m >= want) ?? 45;
}

export const MAX_PREP_ADJUSTMENTS = 2;
export const ADD_MINUTES = [5, 10, 15] as const;
export type AddMinutes = (typeof ADD_MINUTES)[number];
