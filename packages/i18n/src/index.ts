// Public surface of @maple/i18n for browser and shared code. No catalogs here (they would ship to every page):
// server code imports getTranslator / messagesFor from "@maple/i18n/server" (AGENTS §5: every visible string goes through i18n).
export * from "./shared.ts";
export { I18nOverlay, I18nProvider, useLocale, useT } from "./react/index.ts";
export type { MessageKey } from "./messages/index.ts"; // type only
