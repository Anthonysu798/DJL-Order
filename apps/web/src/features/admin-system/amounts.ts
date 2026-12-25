// Sizes and spans of time as a person reads them: "1.4 GB", "3 d 4 h". Machine figures only; money never comes through here.
import type { Locale } from "@maple/i18n";

const UNITS = [["gigabyte", 1024 ** 3], ["megabyte", 1024 ** 2], ["kilobyte", 1024]] as const;

export function formatBytes(bytes: number, locale: Locale): string {
  const [unit, size] = UNITS.find(([, s]) => bytes >= s) ?? ["kilobyte", 1024];
  return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: bytes >= 1024 ** 3 ? 1 : 0 }).format(bytes / size);
}

/** The two largest parts of a span: days and hours, hours and minutes, or minutes alone. */
export function formatSpan(seconds: number, locale: Locale): string {
  const part = (value: number, unit: "day" | "hour" | "minute") => new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short" }).format(value);
  const d = Math.floor(seconds / 86_400);
  const h = Math.floor((seconds % 86_400) / 3_600);
  const m = Math.floor((seconds % 3_600) / 60);
  if (d > 0) return `${part(d, "day")} ${part(h, "hour")}`;
  if (h > 0) return `${part(h, "hour")} ${part(m, "minute")}`;
  return part(m, "minute");
}

export const share = (part: number, whole: number): number => (whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0);
