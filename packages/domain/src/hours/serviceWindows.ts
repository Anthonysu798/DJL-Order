// Category service windows (specs/02 §2 available_windows) and the "86 until end of today" boundary (§4, CAT-004).
import type { ServiceWindow } from "../catalog/index.ts";
import { inWindows, toWindow, type Window } from "./schedule.ts";
import { addDays, localParts, wallToInstant } from "./zone.ts";

/** Store-local hour at which "today" ends for sold-out items: late-night service belongs to the previous day. */
export const SERVICE_DAY_ENDS_AT_MINUTES = 4 * 60;

function windowsOn(windows: readonly ServiceWindow[], weekday: number): Window[] {
  return windows.filter((w) => w.days.includes(weekday)).map((w) => toWindow(w.from, w.to));
}

/**
 * Whether a category is served at `instant`, on the store-local wall clock. null = always served.
 * A window with `to < from` starts on its listed day and runs into the next. An empty list is never served.
 */
export function isWithinWindows(windows: readonly ServiceWindow[] | null, instant: Date, timeZone: string): boolean {
  if (windows === null) return true;
  const { weekday, minutes } = localParts(instant, timeZone);
  const yesterday = weekday === 1 ? 7 : weekday - 1;
  return inWindows(windowsOn(windows, weekday), windowsOn(windows, yesterday), minutes);
}

/** The next store-local 04:00 strictly after `instant` (default `unavailable_until` for an 86, §4). */
export function endOfServiceDay(instant: Date, timeZone: string): Date {
  const { date } = localParts(instant, timeZone);
  for (let d = 0; d <= 2; d += 1) {
    const candidate = wallToInstant(addDays(date, d), SERVICE_DAY_ENDS_AT_MINUTES, timeZone);
    if (candidate.getTime() > instant.getTime()) return candidate;
  }
  // Unreachable for real zones (04:00 occurs at least once within any two days); keeps the type total.
  return wallToInstant(addDays(date, 3), SERVICE_DAY_ENDS_AT_MINUTES, timeZone);
}
