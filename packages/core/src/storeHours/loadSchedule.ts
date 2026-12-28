// A store's opening hours and its holidays as the hours rules want them (@maple/domain hours, 02 §3). One reader for everyone who asks
// "open?": the menu, the cart, search, the dashboard and the moment a payment arrives.
import type { HoursOverride, StoreSchedule, WeeklyHoursRow } from "@maple/domain";
import type { ClientBase } from "pg";

const hhmm = (t: string): string => t.slice(0, 5);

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
