// The restaurant's own names in other languages, as typed. Empty fields are dropped; none at all is sent as {} (clears them).
import { LOCALES, type Locale } from "@maple/i18n";
import type { NameI18nWire } from "@maple/contracts";

export type Names = Readonly<Partial<Record<Locale, string>>>;

export function namesToSend(names: Names): NameI18nWire {
  const out: NameI18nWire = {};
  for (const l of LOCALES) {
    const text = names[l]?.trim();
    if (text) out[l] = text;
  }
  return out;
}

export const countNames = (names: Names): number => Object.keys(namesToSend(names)).length;
