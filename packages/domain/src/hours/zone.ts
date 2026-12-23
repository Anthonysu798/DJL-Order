// Store-local wall time from UTC instants with the IANA database (specs/02 §3).
// Temporal is not in Node 24, so this uses Intl.DateTimeFormat; offsets are found by formatting, never hard-coded.

export const MINUTE = 60_000;
export const DAY_MINUTES = 1440;
const DAY = DAY_MINUTES * MINUTE;

export interface LocalParts {
  /** Store-local calendar date "YYYY-MM-DD". */
  readonly date: string;
  /** ISO weekday, 1 = Monday … 7 = Sunday. */
  readonly weekday: number;
  /** Whole minutes since store-local midnight (0…1439). */
  readonly minutes: number;
}

// Formatter construction is the slow part of Intl; one per zone is enough. Memoising keeps results deterministic.
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** The store-local wall clock of `ms`, expressed as if it were a UTC timestamp (seconds precision). */
function wallMsAt(ms: number, timeZone: string): number {
  const p: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(new Date(ms))) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  const { year = 0, month = 1, day = 1, hour = 0, minute = 0, second = 0 } = p;
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

/** UTC offset in ms (local − UTC) in force at `ms`; −3:30 for St. John's standard time is −12_600_000. */
export function offsetAt(ms: number, timeZone: string): number {
  const whole = Math.floor(ms / 1000) * 1000;
  return wallMsAt(whole, timeZone) - whole;
}

function isoDate(wallMs: number): string {
  return new Date(wallMs).toISOString().slice(0, 10);
}

/** ISO weekday (1 = Mon) of a "YYYY-MM-DD" date. */
export function weekdayOf(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Calendar arithmetic on "YYYY-MM-DD" (no time zone involved). */
export function addDays(date: string, days: number): string {
  return isoDate(Date.parse(`${date}T00:00:00Z`) + days * DAY);
}

export function localParts(instant: Date, timeZone: string): LocalParts {
  const wall = wallMsAt(instant.getTime(), timeZone);
  const date = isoDate(wall);
  const minutes = Math.floor((wall - Date.parse(`${date}T00:00:00Z`)) / MINUTE);
  return { date, weekday: weekdayOf(date), minutes };
}

function wallAsUtc(date: string, minutes: number): number {
  return Date.parse(`${date}T00:00:00Z`) + minutes * MINUTE;
}

/**
 * Every instant whose local wall clock reads `date` + `minutes`: two during a fall-back overlap,
 * none inside a spring-forward gap (those moments simply never happen), one otherwise.
 */
export function wallOccurrences(date: string, minutes: number, timeZone: string): number[] {
  const wall = wallAsUtc(date, minutes);
  // Canadian zones change offset at most once a day, so the offsets 12 h either side cover both candidates.
  const offsets = new Set([offsetAt(wall - DAY / 2, timeZone), offsetAt(wall + DAY / 2, timeZone)]);
  const found = [...offsets].map((o) => wall - o).filter((t) => wallMsAt(t, timeZone) === wall);
  return [...new Set(found)].sort((a, b) => a - b);
}

/**
 * The first instant at which the local wall clock reads `date` + `minutes`; for a time inside a
 * spring-forward gap, the instant of the jump (the first moment the clock reads later than it).
 */
export function wallToInstant(date: string, minutes: number, timeZone: string): Date {
  const [first] = wallOccurrences(date, minutes, timeZone);
  if (first !== undefined) return new Date(first);
  const wall = wallAsUtc(date, minutes);
  let lo = wall - offsetAt(wall + DAY / 2, timeZone); // reads earlier than the gap
  let hi = wall - offsetAt(wall - DAY / 2, timeZone); // reads later than the gap
  while (hi - lo > MINUTE) {
    const mid = lo + Math.floor((hi - lo) / 2 / MINUTE) * MINUTE;
    if (wallMsAt(mid, timeZone) >= wall) hi = mid;
    else lo = mid;
  }
  return new Date(hi);
}

/** Instants (minute precision) where the zone's UTC offset changes in [fromMs, toMs]. */
export function offsetChanges(fromMs: number, toMs: number, timeZone: string): number[] {
  const out: number[] = [];
  for (let start = fromMs; start < toMs; start += DAY / 2) {
    let lo = Math.floor(start / MINUTE) * MINUTE;
    let hi = lo + DAY / 2;
    const before = offsetAt(lo, timeZone);
    if (offsetAt(hi, timeZone) === before) continue;
    while (hi - lo > MINUTE) {
      const mid = lo + Math.floor((hi - lo) / 2 / MINUTE) * MINUTE;
      if (offsetAt(mid, timeZone) === before) lo = mid;
      else hi = mid;
    }
    out.push(hi);
  }
  return out;
}
