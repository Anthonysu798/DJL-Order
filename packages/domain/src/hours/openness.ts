// Is the store open, and when does that change (specs/02 §3, CAT-006, CAT-007).
// Everything is judged on the store-local wall clock of the instant. That one rule gives both DST behaviours:
// spring forward shortens a window touching the gap (those wall times never occur, nothing shifts), and on
// fall-back night the store is open if either occurrence of a repeated wall time falls in a window.
import { inWindows, windowsForDate, type ServiceKind, type StoreSchedule } from "./schedule.ts";
import { DAY_MINUTES, MINUTE, addDays, localParts, offsetChanges, wallOccurrences } from "./zone.ts";

const DAY = DAY_MINUTES * MINUTE;
export const DEFAULT_HORIZON_DAYS = 8;

export function isOpenAt(schedule: StoreSchedule, instant: Date, service: ServiceKind): boolean {
  const { date, minutes } = localParts(instant, schedule.timeZone);
  const today = windowsForDate(schedule, date, service);
  // An override on the previous day governs that day's overnight spill too, so yesterday is derived the same way.
  const yesterday = windowsForDate(schedule, addDays(date, -1), service);
  return inWindows(today, yesterday, minutes);
}

/**
 * Every instant in (fromMs, toMs] where the open/closed state can change: each window edge at each of its
 * wall-clock occurrences, plus every UTC-offset change (the wall clock jumps there, so the state may too).
 */
function candidateInstants(schedule: StoreSchedule, service: ServiceKind, fromMs: number, toMs: number): number[] {
  const tz = schedule.timeZone;
  const firstDate = addDays(localParts(new Date(fromMs), tz).date, -1);
  const days = Math.ceil((toMs - fromMs) / DAY) + 2;
  const edges: number[] = [];
  for (let d = 0; d <= days; d += 1) {
    const date = addDays(firstDate, d);
    for (const w of windowsForDate(schedule, date, service)) {
      edges.push(...wallOccurrences(date, w.open, tz));
      const closeDate = addDays(date, Math.floor(w.close / DAY_MINUTES));
      edges.push(...wallOccurrences(closeDate, w.close % DAY_MINUTES, tz));
    }
  }
  edges.push(...offsetChanges(fromMs, toMs, tz));
  return [...new Set(edges)].filter((t) => t > fromMs && t <= toMs).sort((a, b) => a - b);
}

/** The first instant after `instant` (within the horizon) at which the state becomes `wantOpen`. */
function nextFlip(schedule: StoreSchedule, instant: Date, service: ServiceKind, wantOpen: boolean, horizonDays: number): Date | null {
  const end = instant.getTime() + horizonDays * DAY;
  // Scan a day at a time: most answers are within hours, and search ranks many stores per request.
  for (let from = instant.getTime(); from < end; from += DAY) {
    for (const t of candidateInstants(schedule, service, from, Math.min(from + DAY, end))) {
      if (isOpenAt(schedule, new Date(t), service) === wantOpen) return new Date(t);
    }
  }
  return null;
}

/**
 * When the currently open period ends (adjacent windows such as 11:00–15:00 + 15:00–22:00 count as one).
 * null when closed now, or when the store stays open for the whole horizon.
 */
export function closingTimeAfter(
  schedule: StoreSchedule, instant: Date, service: ServiceKind, horizonDays = DEFAULT_HORIZON_DAYS,
): Date | null {
  if (!isOpenAt(schedule, instant, service)) return null;
  return nextFlip(schedule, instant, service, false, horizonDays);
}

/** The earliest instant ≥ `instant` at which the store is open (`instant` itself when open now); null if none within the horizon. */
export function nextOpening(
  schedule: StoreSchedule, instant: Date, service: ServiceKind, horizonDays = DEFAULT_HORIZON_DAYS,
): Date | null {
  if (isOpenAt(schedule, instant, service)) return instant;
  return nextFlip(schedule, instant, service, true, horizonDays);
}
