// "Mon–Fri, 7:00 a.m. – 11:00 a.m." for a menu section served only at certain times (02 §2, 07 UX-003).
import type { Locale } from "../locale/index.ts";
import { formatClock, formatList } from "./time.ts";

export interface ServiceTimes { readonly days: readonly number[]; readonly from: string; readonly to: string }

const MONDAY = Date.UTC(2024, 0, 1);
const DAY_MS = 86_400_000;
const EVERY_DAY = 7;

function weekday(day: number, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(MONDAY + (day - 1) * DAY_MS);
}

/** [1,2,3,5] → "Mon–Wed, Fri". Two neighbours stay a list: "Sat, Sun" reads better than a range. */
function formatDays(days: readonly number[], locale: Locale): string {
  const runs: number[][] = [];
  for (const d of [...new Set(days)].sort((a, b) => a - b)) {
    const run = runs.at(-1);
    if (run && run.at(-1) === d - 1) run.push(d); else runs.push([d]);
  }
  return formatList(runs.flatMap((r) => (r.length > 2 ? [`${weekday(r[0] ?? 1, locale)}–${weekday(r.at(-1) ?? 1, locale)}`] : r.map((d) => weekday(d, locale)))), locale);
}

const clock = (hhmm: string, locale: Locale) => formatClock(`2024-01-01T${hhmm}:00Z`, locale, "UTC");

export function formatServiceTimes(windows: readonly ServiceTimes[], locale: Locale): string {
  const chinese = locale.startsWith("zh");
  return windows.map((w) => {
    const hours = `${clock(w.from, locale)} – ${clock(w.to, locale)}`;
    return new Set(w.days).size === EVERY_DAY ? hours : `${formatDays(w.days, locale)}${chinese ? " " : ", "}${hours}`;
  }).join(chinese ? "；" : "; ");
}
