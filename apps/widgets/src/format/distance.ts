// Distances are display-only numbers from search (not money), shown with one decimal in the user's locale.
import type { Locale } from "@maple/i18n/agent";

export function formatKm(km: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: km < 10 ? 1 : 0 }).format(km);
}
