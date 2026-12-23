// Change vs a comparison period, as the StatTile delta contract wants it.
import type { Locale } from "@maple/i18n";

export interface Delta { readonly text: string; readonly direction: "up" | "down" | "flat" }

export function percentDelta(current: number, previous: number, locale: Locale): Delta {
  if (previous === 0) return { text: "—", direction: "flat" };
  const ratio = (current - previous) / previous;
  const direction = Math.abs(ratio) < 0.005 ? "flat" : ratio > 0 ? "up" : "down";
  return { text: new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" }).format(ratio), direction };
}

export function countDelta(current: number, previous: number, locale: Locale): Delta {
  const d = current - previous;
  return { text: new Intl.NumberFormat(locale, { signDisplay: "exceptZero" }).format(d), direction: d === 0 ? "flat" : d > 0 ? "up" : "down" };
}

export function weekdayName(ms: number, locale: Locale, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "short", timeZone }).format(new Date(ms));
}
