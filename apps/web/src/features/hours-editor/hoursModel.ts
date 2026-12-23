// Pure helpers for the hours editor: minutes math, overnight windows, copy-to-days and client-side checks.
// The server re-validates (core replaceHours); these checks only give earlier, field-level feedback.
import type { HoursBody } from "@maple/contracts";
import type { MessageKey } from "@maple/i18n";

export type Weekly = HoursBody["weekly"][number];
export type Override = HoursBody["overrides"][number];
export type HoursIssue =
  | { readonly code: "needOne" }
  | { readonly code: "overlap" | "sameTimes"; readonly weekday: number }
  | { readonly code: "specialTimes" | "duplicateDate"; readonly date: string };

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

const WEEKDAY_KEYS = {
  1: "hours.weekday.1", 2: "hours.weekday.2", 3: "hours.weekday.3", 4: "hours.weekday.4", 5: "hours.weekday.5", 6: "hours.weekday.6", 7: "hours.weekday.7",
} as const satisfies Record<(typeof WEEKDAYS)[number], MessageKey>;

/** Catalog key for an ISO weekday (1 = Monday); a typed key, so a typo fails the typecheck instead of showing a key. */
export function weekdayKey(day: number): MessageKey {
  return WEEKDAY_KEYS[day as keyof typeof WEEKDAY_KEYS] ?? WEEKDAY_KEYS[1];
}
const DAY = 24 * 60;

export function toMinutes(hhmm: string): number {
  const [h = "0", m = "0"] = hhmm.split(":");
  return Number.parseInt(h, 10) * 60 + Number.parseInt(m, 10);
}

/** "22:00" + 120 → "00:00" (wraps past midnight). */
export function addMinutes(hhmm: string, minutes: number): string {
  const m = (((toMinutes(hhmm) + minutes) % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** A window that closes at or before it opens runs past midnight (e.g. 22:00–02:00). */
export function isOvernight(w: Pick<Weekly, "opens_at" | "closes_at">): boolean {
  return toMinutes(w.closes_at) <= toMinutes(w.opens_at);
}

/** [start, end) in minutes from the start of the window's weekday; end may exceed 1440 for overnight. */
export function span(w: Pick<Weekly, "opens_at" | "closes_at">): readonly [number, number] {
  const start = toMinutes(w.opens_at);
  const end = toMinutes(w.closes_at);
  return [start, end <= start ? end + DAY : end];
}

export function windowsFor(weekly: readonly Weekly[], weekday: number): Weekly[] {
  return weekly.filter((w) => w.weekday === weekday).sort((a, b) => toMinutes(a.opens_at) - toMinutes(b.opens_at));
}

export function copyDay(weekly: readonly Weekly[], from: number, to: readonly number[]): Weekly[] {
  const source = windowsFor(weekly, from);
  const kept = weekly.filter((w) => w.weekday === from || !to.includes(w.weekday));
  return [...kept, ...to.filter((d) => d !== from).flatMap((d) => source.map((w) => ({ ...w, weekday: d })))];
}

function overlaps(a: Weekly, b: Weekly): boolean {
  if (a.service !== "ALL" && b.service !== "ALL" && a.service !== b.service) return false;
  const [a0, a1] = span(a);
  const [b0, b1] = span(b);
  return a0 < b1 && b0 < a1;
}

export function checkHours(body: Pick<HoursBody, "weekly" | "overrides">): HoursIssue[] {
  const issues: HoursIssue[] = [];
  if (body.weekly.length === 0) issues.push({ code: "needOne" });
  for (const day of WEEKDAYS) {
    const ws = windowsFor(body.weekly, day);
    if (ws.some((w) => w.opens_at === w.closes_at)) issues.push({ code: "sameTimes", weekday: day });
    if (ws.some((w, i) => ws.slice(i + 1).some((v) => overlaps(w, v)))) issues.push({ code: "overlap", weekday: day });
  }
  const seen = new Set<string>();
  for (const o of body.overrides) {
    if (seen.has(o.date)) issues.push({ code: "duplicateDate", date: o.date });
    seen.add(o.date);
    if (!o.closed && (!o.opens_at || !o.closes_at || o.opens_at === o.closes_at)) issues.push({ code: "specialTimes", date: o.date });
  }
  return issues;
}

/** Stable comparison for the "unsaved changes" state. */
export function sameHours(a: Pick<HoursBody, "weekly" | "overrides">, b: Pick<HoursBody, "weekly" | "overrides">): boolean {
  const norm = (h: Pick<HoursBody, "weekly" | "overrides">) => JSON.stringify({
    w: [...h.weekly].map((x) => `${x.weekday}|${x.opens_at}|${x.closes_at}|${x.service}`).sort(),
    o: [...h.overrides].map((x) => `${x.date}|${x.closed}|${x.opens_at ?? ""}|${x.closes_at ?? ""}|${x.note ?? ""}`).sort(),
  });
  return norm(a) === norm(b);
}
