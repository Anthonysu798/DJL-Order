// Supported locale codes without zod, so browser bundles (widgets, web) can import them for free.
export const LOCALE_CODES = ["en-CA", "fr-CA", "zh-Hans", "zh-Hant"] as const;
export type LocaleCode = (typeof LOCALE_CODES)[number];

/** URL path prefix per locale (07 §8): `/zh/c/<id>` opens the checkout in Simplified Chinese. */
export const LOCALE_URL_PREFIX: Readonly<Record<LocaleCode, string>> = { "en-CA": "en", "fr-CA": "fr", "zh-Hans": "zh", "zh-Hant": "zh-hant" };
