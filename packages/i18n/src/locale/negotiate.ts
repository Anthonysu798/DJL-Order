// Locale detection (07 §8): URL prefix > explicit choice (cookie) > account setting > Accept-Language > en-CA.
// Headers are attacker-controlled: bounded length and entry count, strict q parsing, unknown tags ignored (M8 A5).
import { LOCALE_URL_PREFIX } from "@maple/contracts/locale-codes";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./locales.ts";

const MAX_HEADER_CHARS = 1024;
const MAX_ENTRIES = 24;
const Q_VALUE = /^q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/i;

/** Maps one BCP 47 tag (any case, `-` or `_`) to a supported locale, or null. */
export function matchLanguageTag(tag: string): Locale | null {
  const parts = tag.trim().toLowerCase().split(/[-_]/).filter(Boolean);
  const [lang, ...rest] = parts;
  if (lang === "*") return DEFAULT_LOCALE;
  if (lang === "zh") {
    if (rest.includes("hans")) return "zh-Hans";
    if (rest.includes("hant") || rest.some((r) => r === "tw" || r === "hk" || r === "mo")) return "zh-Hant";
    return "zh-Hans";
  }
  if (lang === "yue") return "zh-Hant"; // Cantonese readers write Traditional characters
  if (lang === "fr") return "fr-CA";
  if (lang === "en") return "en-CA";
  return null;
}

/** Best supported locale from an Accept-Language header (q-values honoured, ties keep header order). */
export function negotiateLocale(header: string | null | undefined): Locale {
  if (!header) return DEFAULT_LOCALE;
  const entries: Array<{ tag: string; q: number; at: number }> = [];
  for (const [at, raw] of header.slice(0, MAX_HEADER_CHARS).split(",", MAX_ENTRIES).entries()) {
    const [tag = "", ...params] = raw.split(";").map((s) => s.trim());
    if (!tag || tag.length > 35) continue;
    let q = 1;
    for (const p of params) {
      const m = Q_VALUE.exec(p.replace(/\s+/g, ""));
      if (m) q = Number(m[1]);
      else if (/^q=/i.test(p.replace(/\s+/g, ""))) q = 0; // malformed weight: ignore the entry
    }
    if (q > 0) entries.push({ tag, q, at });
  }
  entries.sort((a, b) => b.q - a.q || a.at - b.at);
  for (const e of entries) {
    const locale = matchLanguageTag(e.tag);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}

const BY_PREFIX: ReadonlyMap<string, Locale> = new Map<string, Locale>([
  ["en", "en-CA"], ["en-ca", "en-CA"], ["fr", "fr-CA"], ["fr-ca", "fr-CA"],
  ["zh", "zh-Hans"], ["zh-hans", "zh-Hans"], ["zh-hant", "zh-Hant"],
]);

/** URL path prefix for a locale, without slashes (`/zh/c/…`). */
export function localePrefix(locale: Locale): string {
  return LOCALE_URL_PREFIX[locale];
}

/** Locale for a first path segment (case-insensitive), or null when the segment is not a locale prefix. */
export function localeFromPrefix(segment: string | undefined): Locale | null {
  if (!segment || segment.length > 7) return null;
  return BY_PREFIX.get(segment.toLowerCase()) ?? null;
}

export interface LocaleSignals {
  readonly prefix?: string | null;
  readonly cookie?: string | null;
  readonly account?: string | null;
  readonly acceptLanguage?: string | null;
}

/** Applies the 07 §8 precedence. Every input is untrusted; invalid values are skipped, never echoed. */
export function resolveLocale(s: LocaleSignals): Locale {
  if (isLocale(s.prefix)) return s.prefix;
  if (isLocale(s.cookie)) return s.cookie;
  if (isLocale(s.account)) return s.account;
  return negotiateLocale(s.acceptLanguage);
}
