// What the language page shows for each language, and the words of its small preview. A language's own name comes from
// LOCALE_NAMES (always written in itself); the tile letters are its own abbreviation, so neither is translated.
import type { Locale, MessageKey } from "@maple/i18n";

/** The letters in the tile at the start of a row. */
export const LANGUAGE_TILE: Readonly<Record<Locale, string>> = { "en-CA": "En", "fr-CA": "Fr", "zh-Hans": "简", "zh-Hant": "繁" };

/** The language named for the reader ("French (Canada)"), under its own name. */
export const LANGUAGE_NAME: Readonly<Record<Locale, MessageKey>> = {
  "en-CA": "lang.name.enCA", "fr-CA": "lang.name.frCA", "zh-Hans": "lang.name.zhHans", "zh-Hant": "lang.name.zhHant",
};

/** The preview is drawn with the words the real pages use, so it cannot drift from them. */
const PREVIEW_KEYS = {
  brand: "common.appName", cart: "shop.shell.cart", pickup: "shop.search.pickup", delivery: "shop.search.delivery", again: "account.orders.again",
  home: "frame.nav.home", search: "frame.nav.search", orders: "frame.nav.orders", account: "frame.nav.account",
} as const satisfies Readonly<Record<string, MessageKey>>;

export type PreviewWords = Readonly<Record<keyof typeof PREVIEW_KEYS, string>>;
export type LanguagePreviews = Readonly<Record<Locale, PreviewWords>>;

const wordsWith = (t: (key: MessageKey) => string): PreviewWords => ({
  brand: t(PREVIEW_KEYS.brand), cart: t(PREVIEW_KEYS.cart), pickup: t(PREVIEW_KEYS.pickup), delivery: t(PREVIEW_KEYS.delivery), again: t(PREVIEW_KEYS.again),
  home: t(PREVIEW_KEYS.home), search: t(PREVIEW_KEYS.search), orders: t(PREVIEW_KEYS.orders), account: t(PREVIEW_KEYS.account),
});

/** The preview's words in every language. Worked out on the server (the browser holds one language's messages only):
 * the page passes `getTranslator` from `@maple/i18n/server`. */
export function languagePreviews(translatorFor: (locale: Locale) => (key: MessageKey) => string): LanguagePreviews {
  const words = (locale: Locale) => wordsWith(translatorFor(locale));
  // Written out, so a language added to the site without a preview is a type error here.
  return { "en-CA": words("en-CA"), "fr-CA": words("fr-CA"), "zh-Hans": words("zh-Hans"), "zh-Hant": words("zh-Hant") };
}
