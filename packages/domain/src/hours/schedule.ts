// Store schedule shape and the wall-clock windows it yields for one local date (specs/02 §3, 01 store_hours).
import { DomainError } from "../errors.ts";
import { DAY_MINUTES, weekdayOf } from "./zone.ts";

export type HoursService = "ALL" | "PICKUP" | "DELIVERY";
export type ServiceKind = "PICKUP" | "DELIVERY";

export interface WeeklyHoursRow {
  /** ISO weekday, 1 = Monday. */
  readonly weekday: number;
  /** Store-local "HH:MM". */
  readonly opensAt: string;
  /** Store-local "HH:MM"; earlier than opensAt means the window closes after midnight (18:00–02:00). */
  readonly closesAt: string;
  readonly service: HoursService;
}

export interface HoursOverride {
  /** Store-local date "YYYY-MM-DD". */
  readonly date: string;
  readonly closed: boolean;
  readonly opensAt: string | null;
  readonly closesAt: string | null;
}

export interface StoreSchedule {
  /** IANA zone, e.g. "America/Toronto". */
  readonly timeZone: string;
  readonly weekly: readonly WeeklyHoursRow[];
  readonly overrides: readonly HoursOverride[];
}

/** Minutes after the date's local midnight; `close` may exceed 1440 when the window runs past midnight. */
export interface Window {
  readonly open: number;
  readonly close: number;
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "HH:MM" → minutes since midnight. "24:00" (Postgres `time` allows it) is accepted as end of day. */
export function parseHhmm(value: string): number {
  if (value === "24:00") return DAY_MINUTES;
  const m = HHMM.exec(value);
  if (!m) throw new DomainError("INVALID_HOURS", "Time must be HH:MM (24h).", { value });
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * One wall-clock window from an open/close pair. close < open crosses midnight; close == open is read as
 * a full 24 h (00:00–00:00 is how owners enter "open all day"), never as a zero-length window.
 */
export function toWindow(opensAt: string, closesAt: string): Window {
  const open = parseHhmm(opensAt);
  if (open === DAY_MINUTES) throw new DomainError("INVALID_HOURS", "A window cannot open at 24:00.", { opensAt });
  const close = parseHhmm(closesAt);
  return { open, close: close <= open ? close + DAY_MINUTES : close };
}

function overrideFor(schedule: StoreSchedule, date: string): HoursOverride | undefined {
  return schedule.overrides.find((o) => o.date === date);
}

/**
 * Windows that start on local `date` for `service`. An override for the date replaces every weekly row
 * that day (specs/02 §3) and applies to all services, because overrides carry no service column (01).
 */
export function windowsForDate(schedule: StoreSchedule, date: string, service: ServiceKind): Window[] {
  const override = overrideFor(schedule, date);
  if (override) {
    // Not closed but no hours given is ambiguous; treat as closed (safer than taking orders nobody expects).
    if (override.closed || override.opensAt === null || override.closesAt === null) return [];
    return [toWindow(override.opensAt, override.closesAt)];
  }
  const weekday = weekdayOf(date);
  return schedule.weekly
    .filter((r) => r.weekday === weekday && (r.service === "ALL" || r.service === service))
    .map((r) => toWindow(r.opensAt, r.closesAt));
}

/** True when `minutes` on day D is inside today's windows or the overnight spill of yesterday's. */
export function inWindows(today: readonly Window[], yesterday: readonly Window[], minutes: number): boolean {
  if (today.some((w) => minutes >= w.open && minutes < w.close)) return true;
  return yesterday.some((w) => w.close > DAY_MINUTES && minutes + DAY_MINUTES < w.close);
}
