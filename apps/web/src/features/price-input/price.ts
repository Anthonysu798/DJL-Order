// Typed prices → integer cents without floating point (AGENTS §5). Accepts "12", "12.5", "$12.50", "12,50" (fr-CA).
import type { Locale } from "@maple/i18n";
export function parsePriceToCents(input: string): number | null {
  const s = input.trim().replace(/^\$\s*|\s*\$$/g, "").replace(/\s/g, "");
  const m = /^(\d{1,4})(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const dollars = Number.parseInt(m[1] ?? "0", 10);
  const cents = m[2] === undefined ? 0 : Number.parseInt(m[2].padEnd(2, "0"), 10);
  return dollars * 100 + cents;
}

/** Cents → editable text in the person's decimal style ("12.50", fr-CA "12,50"); parsePriceToCents reads both. */
export function centsToInput(cents: number | null, locale: Locale = "en-CA"): string {
  if (cents === null) return "";
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const sep = locale === "fr-CA" ? "," : ".";
  return `${sign}${Math.floor(abs / 100)}${sep}${String(abs % 100).padStart(2, "0")}`;
}
