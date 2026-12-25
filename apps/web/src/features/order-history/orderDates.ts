// The dates of the list: the month a finished order sits under, and its time with the zone. The server's list has no
// zone of the restaurant, so the caller passes one and every time says which zone it is in.
import { formatClock, type Locale } from "@maple/i18n";

const formats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(locale: string, timeZone: string, style: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat | null {
  const key = `${locale}|${timeZone}|${style}`;
  let f = formats.get(key);
  if (!f) {
    try { f = new Intl.DateTimeFormat(locale, { ...options, timeZone }); } catch { return null; }
    formats.set(key, f);
  }
  return f;
}
function parts(at: string, locale: string, timeZone: string, style: string, options: Intl.DateTimeFormatOptions): readonly Intl.DateTimeFormatPart[] {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return [];
  return dateFormat(locale, timeZone, style, options)?.formatToParts(d) ?? [];
}

/** "2026-12" in that zone, to group by; "" when the date cannot be read. */
export function monthKey(at: string, timeZone: string): string {
  const p = parts(at, "en-CA", timeZone, "key", { year: "numeric", month: "2-digit" });
  const year = p.find((x) => x.type === "year")?.value;
  const month = p.find((x) => x.type === "month")?.value;
  return year && month ? `${year}-${month}` : "";
}

/** "December 2026", as the reader's language writes it. */
export function monthLabel(at: string, locale: Locale, timeZone: string): string {
  const p = parts(at, locale, timeZone, "month", { year: "numeric", month: "long" });
  return p.length > 0 ? p.map((x) => x.value).join("") : "—";
}

/** "12:41 p.m. EST": the zone goes last in every language. */
export function clockWithZone(at: string, locale: Locale, timeZone: string): string {
  const zone = parts(at, locale, timeZone, "zone", { hour: "numeric", timeZoneName: "short" }).find((x) => x.type === "timeZoneName")?.value ?? "";
  return `${formatClock(at, locale, timeZone)} ${zone}`.trim();
}

export interface MonthGroup<T> { readonly key: string; readonly at: string; readonly rows: readonly T[] }

/** Rows under their month, in the order given (the list is newest first, so the months are too). */
export function byMonth<T extends { readonly placed_at: string }>(rows: readonly T[], timeZone: string): readonly MonthGroup<T>[] {
  const groups: { key: string; at: string; rows: T[] }[] = [];
  for (const row of rows) {
    const key = monthKey(row.placed_at, timeZone);
    const last = groups.at(-1);
    if (last && last.key === key) last.rows.push(row); else groups.push({ key, at: row.placed_at, rows: [row] });
  }
  return groups;
}
