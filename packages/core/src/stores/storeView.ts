// Reads one store as the dashboard sees it (contracts StoreView), with open/closed computed in the store's timezone.
import { AppError, type StoreView } from "@maple/contracts";
import { closingTimeAfter, isOpenAt, nextOpening, type HoursOverride, type StoreSchedule, type WeeklyHoursRow } from "@maple/domain";
import type { ClientBase } from "pg";
import { ordersOff } from "../permits/index.ts";

interface StoreRow {
  id: string; slug: string; name: string; description: string | null; city: string; province: string; timezone: string;
  status: StoreView["status"]; version: number; pause_reason: string | null; paused_until: Date | null;
  busy_extra_minutes: number; busy_until: Date | null; accepts_pickup: boolean; accepts_delivery: boolean;
  order_source: "DIRECT" | "POS"; prep_time_minutes: number; accept_timeout_seconds: number;
  min_order_cents: string; max_order_cents: string; cuisine_tags: string[]; pickup_instructions: string | null; phone_e164: string;
}
const hhmm = (t: string): string => t.slice(0, 5);
const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

export async function loadSchedule(tx: ClientBase, storeId: string, timeZone: string): Promise<StoreSchedule> {
  const weekly = await tx.query<{ weekday: number; opens_at: string; closes_at: string; service: WeeklyHoursRow["service"] }>(
    "SELECT weekday, opens_at::text, closes_at::text, service FROM store_hours WHERE store_id = $1 ORDER BY weekday, opens_at", [storeId]);
  const overrides = await tx.query<{ date: string; closed: boolean; opens_at: string | null; closes_at: string | null }>(
    "SELECT date::text, closed, opens_at::text, closes_at::text FROM store_hours_overrides WHERE store_id = $1 ORDER BY date", [storeId]);
  return {
    timeZone,
    weekly: weekly.rows.map((r) => ({ weekday: r.weekday, opensAt: hhmm(r.opens_at), closesAt: hhmm(r.closes_at), service: r.service })),
    overrides: overrides.rows.map((r): HoursOverride => ({
      date: r.date, closed: r.closed, opensAt: r.opens_at ? hhmm(r.opens_at) : null, closesAt: r.closes_at ? hhmm(r.closes_at) : null })),
  };
}

/** Throws NOT_FOUND when the row is not visible to the caller (RLS). */
/** Reads the store for a decision that is then written: a suspension or another pause can't slip in between. */
export async function lockStoreView(tx: ClientBase, storeId: string, now: Date): Promise<StoreView> {
  await tx.query("SELECT 1 FROM stores WHERE id = $1 FOR UPDATE", [storeId]);
  return readStoreView(tx, storeId, now);
}

export async function readStoreView(tx: ClientBase, storeId: string, now: Date): Promise<StoreView> {
  const found = await tx.query<StoreRow>(
    `SELECT id, slug, name, description, city, province, timezone, status, version, pause_reason, paused_until,
            busy_extra_minutes, busy_until, accepts_pickup, accepts_delivery, order_source, prep_time_minutes,
            accept_timeout_seconds, min_order_cents, max_order_cents, cuisine_tags, pickup_instructions, phone_e164
     FROM stores WHERE id = $1`, [storeId]);
  const s = found.rows[0];
  if (!s) throw new AppError("NOT_FOUND", "Store not found");
  const schedule = await loadSchedule(tx, storeId, s.timezone);
  const notes = await tx.query<{ date: string; note: string | null }>("SELECT date::text, note FROM store_hours_overrides WHERE store_id = $1", [storeId]);
  const noteOf = new Map(notes.rows.map((n) => [n.date, n.note]));
  const busyActive = s.busy_extra_minutes > 0 && (s.busy_until === null || s.busy_until > now);
  const open = isOpenAt(schedule, now, "PICKUP");
  return {
    id: s.id, slug: s.slug, name: s.name, description: s.description, city: s.city, province: s.province, timezone: s.timezone,
    status: s.status, version: s.version,
    pause: s.status === "PAUSED" ? { reason: s.pause_reason ?? "MANUAL", until: iso(s.paused_until) } : null,
    orders_off: s.status === "LIVE" || s.status === "PAUSED" ? await ordersOff(tx, storeId, now) : [],
    busy: { extra_minutes: busyActive ? s.busy_extra_minutes : 0, until: busyActive ? iso(s.busy_until) : null },
    open_now: open, closes_at: open ? iso(closingTimeAfter(schedule, now, "PICKUP")) : null,
    next_open_at: open ? null : iso(nextOpening(schedule, now, "PICKUP")),
    accepts_pickup: s.accepts_pickup, accepts_delivery: s.accepts_delivery, order_source: s.order_source,
    prep_time_minutes: s.prep_time_minutes, accept_timeout_seconds: s.accept_timeout_seconds,
    min_order_cents: Number(s.min_order_cents), max_order_cents: Number(s.max_order_cents),
    cuisine_tags: s.cuisine_tags, pickup_instructions: s.pickup_instructions, phone_e164: s.phone_e164,
    hours: schedule.weekly.map((w) => ({ weekday: w.weekday, opens_at: w.opensAt, closes_at: w.closesAt, service: w.service })),
    overrides: schedule.overrides.map((o) => ({ date: o.date, closed: o.closed, opens_at: o.opensAt, closes_at: o.closesAt, note: noteOf.get(o.date) ?? null })),
  };
}
