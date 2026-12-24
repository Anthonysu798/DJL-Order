// The same page in each language, for search engines (07 §8). English lives at the address without a language, which is also the one
// for everybody else; /en/… still opens, and names the plain address as the one to list. A page served in French because of a
// cookie names /fr/… the same way.
import { DEFAULT_LOCALE, htmlLang, localePrefix, LOCALES, type Locale } from "@maple/i18n/locale";
import type { Metadata } from "next";

/** Links inside a page keep the reader's language in the address when it is there already (`base` is "" or "/fr"). */
export const baseOf = (locale: Locale, prefixed: boolean) => (prefixed ? `/${localePrefix(locale)}` : "");
export const within = (base: string, path: string) => (path === "/" ? base || "/" : `${base}${path}`);
export const localizedPath = (locale: Locale, path: string) => within(locale === DEFAULT_LOCALE ? "" : `/${localePrefix(locale)}`, path);

export function languageAlternates(path: string, locale: Locale): NonNullable<Metadata["alternates"]> & { readonly canonical: string } {
  return { canonical: localizedPath(locale, path), languages: { ...Object.fromEntries(LOCALES.map((l) => [htmlLang(l), localizedPath(l, path)])), "x-default": path } };
}
