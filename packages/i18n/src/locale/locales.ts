// Supported locales (07 §8). The list itself lives in @maple/contracts so the API, MCP inputs and DB CHECK agree.
// en-CA is the source catalog; fr-CA and zh-Hant are machine-drafted until reviewed (flagged, QC launch blocked on fr-CA).
import { LOCALE_CODES, type LocaleCode } from "@maple/contracts/locale-codes";

export const LOCALES = LOCALE_CODES;
export type Locale = LocaleCode;
export const DEFAULT_LOCALE: Locale = "en-CA";

/** Catalogs a human translator has not reviewed yet. The UI shows a notice next to them. */
export const MACHINE_DRAFTED: ReadonlySet<Locale> = new Set<Locale>(["fr-CA", "zh-Hant"]);

/** Each language named in itself, for language pickers (always shown with `lang` set to the locale). */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = {
  "en-CA": "English", "fr-CA": "Français", "zh-Hans": "简体中文", "zh-Hant": "繁體中文",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** `lang` attribute (BCP 47) for a locale; Chinese scripts carry the Canadian region. */
export function htmlLang(locale: Locale): string {
  return locale === "zh-Hans" ? "zh-Hans-CA" : locale === "zh-Hant" ? "zh-Hant-CA" : locale;
}

/** Text direction. Every shipped locale is left-to-right; a right-to-left locale only needs adding here. */
const RTL: ReadonlySet<Locale> = new Set<Locale>();

export function textDirection(locale: Locale): "ltr" | "rtl" {
  return RTL.has(locale) ? "rtl" : "ltr";
}
