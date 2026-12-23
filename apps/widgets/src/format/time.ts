// Times shown in widgets: the host's time zone when it tells us (ui/initialize hostContext.timeZone), else the device's.
import { formatClock, type Locale } from "@maple/i18n/agent";

export function formatTime(iso: string, locale: Locale, timeZone: string | undefined): string {
  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  return formatClock(iso, locale, zone);
}

/** Whole minutes left until `iso`, rounded up; 0 once it has passed. Invalid dates count as expired. */
export function minutesLeft(iso: string, nowMs: number): number {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return 0;
  return Math.max(0, Math.ceil((at - nowMs) / 60_000));
}

export function hasPassed(iso: string, nowMs: number): boolean {
  const at = Date.parse(iso);
  return Number.isNaN(at) || at <= nowMs;
}
