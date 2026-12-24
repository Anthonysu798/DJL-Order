// Times and durations. Store-local wall time uses the store's IANA zone (AGENTS §7). Formatters are cached; bad input
// never throws (M8 A3): an invalid date renders "—", an unknown time zone falls back to the default store zone.
import type { Locale } from "../locale/index.ts";

export const FALLBACK_TIME_ZONE = "America/Toronto";
const NO_DATE = "—";
const formats = new Map<string, Intl.DateTimeFormat>();

function dateFormat(locale: Locale, timeZone: string, style: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${timeZone}|${style}`;
  let f = formats.get(key);
  if (!f) {
    try { f = new Intl.DateTimeFormat(locale, { ...options, timeZone }); } catch { f = new Intl.DateTimeFormat(locale, { ...options, timeZone: FALLBACK_TIME_ZONE }); }
    formats.set(key, f);
  }
  return f;
}

function toDate(at: Date | string | number): Date | null {
  const d = at instanceof Date ? at : new Date(at);
  return Number.isNaN(d.getTime()) ? null : d;
}

function format(at: Date | string | number, locale: Locale, timeZone: string, style: string, options: Intl.DateTimeFormatOptions): string {
  const d = toDate(at);
  return d ? dateFormat(locale, timeZone, style, options).format(d) : NO_DATE;
}

export function formatClock(at: Date | string, locale: Locale, timeZone: string): string {
  return format(at, locale, timeZone, "clock", { hour: "numeric", minute: "2-digit" });
}

/** `year`: for a day that can be years away, like the last day of a licence. */
export function formatDay(at: Date | string, locale: Locale, timeZone: string, year = false): string {
  if (year) return format(at, locale, timeZone, "dayOfYear", { year: "numeric", month: "short", day: "numeric" });
  return format(at, locale, timeZone, "day", { weekday: "short", month: "short", day: "numeric" });
}

/** Scheduled times shown to someone who may be elsewhere: day, time and the zone, e.g. "Fri, Dec 26, 6:30 p.m. EST" (07 §8).
 *  A document that is read later also needs the year. */
export function formatScheduled(at: Date | string, locale: Locale, timeZone: string, year = false): string {
  const style = year ? "dated" : "scheduled";
  const time: Intl.DateTimeFormatOptions = { ...(year ? { year: "numeric" } : {}), weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
  const options: Intl.DateTimeFormatOptions = { ...time, timeZoneName: "short" };
  const d = toDate(at);
  if (!d || !locale.startsWith("zh")) return format(at, locale, timeZone, style, options);
  // Chinese formats put the zone inside ("12月21日周一 GMT-5 16:53", "下午4:53 [GMT-5]"); it reads better at the end.
  const zone = dateFormat(locale, timeZone, style, options).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "";
  return `${dateFormat(locale, timeZone, `${style}-time`, time).format(d)} ${zone}`.trim();
}

/** m:ss under an hour, h:mm:ss above. For order age timers and accept-time figures (digits read the same in every locale). */
export function formatElapsed(ms: number): string {
  const total = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

const numbers = new Map<string, Intl.NumberFormat>();
function numberFormat(key: string, make: () => Intl.NumberFormat): Intl.NumberFormat {
  let f = numbers.get(key);
  if (!f) { f = make(); numbers.set(key, f); }
  return f;
}

export function formatPercent(ratio: number, locale: Locale, digits = 0): string {
  return numberFormat(`${locale}|pct|${digits}`, () => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: digits })).format(ratio);
}

export function formatCount(n: number, locale: Locale): string {
  return numberFormat(`${locale}|n`, () => new Intl.NumberFormat(locale)).format(n);
}

/** Joins short labels (modifier choices, tags) the way each script does: "a, b" / "a、b" (M8 A12). */
export function formatList(items: readonly string[], locale: Locale): string {
  return items.filter((s) => s !== "").join(locale.startsWith("zh") ? "、" : ", ");
}
