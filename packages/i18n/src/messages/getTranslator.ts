// Server-side translators and the one-locale message map the browser receives (M8 A1).
import { DEFAULT_LOCALE, type Locale } from "../locale/index.ts";
import { createTranslator, flattenCatalog, type FlatMessages, type Translate, type TranslatorOptions } from "../translate/index.ts";
import { CATALOGS } from "./catalogs.ts";
import type { MessageKey } from "./keys.ts";

const merged = new Map<Locale, FlatMessages>();

/** Flat messages for one locale with English underneath, so a key missing from a drafted catalog reads in English
 * rather than as a raw key. Cached per locale; frozen. */
export function messagesFor(locale: Locale): FlatMessages {
  let m = merged.get(locale);
  if (!m) {
    const source = flattenCatalog(CATALOGS[DEFAULT_LOCALE]);
    m = locale === DEFAULT_LOCALE ? source : Object.freeze({ ...source, ...flattenCatalog(CATALOGS[locale]) });
    merged.set(locale, m);
  }
  return m;
}

/** Only the namespaces a surface needs (e.g. ["common", "checkout"]): smaller payloads for customer pages. */
export function messagesForNamespaces(locale: Locale, namespaces: readonly string[]): FlatMessages {
  const all = messagesFor(locale);
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(all)) if (namespaces.some((ns) => key === ns || key.startsWith(`${ns}.`))) out[key] = value;
  return Object.freeze(out);
}

export function getTranslator(locale: Locale, options?: TranslatorOptions): Translate<MessageKey> {
  return createTranslator<MessageKey>(messagesFor(locale), locale, options);
}
