// The host decides the language (ui/initialize hostContext); the document follows, so :lang(zh) rules and screen readers
// agree. Colours don't follow the chat: there is one light theme (docs/DESIGN.md).
import type { Locale } from "@maple/i18n/agent";

export function applyDocument(locale: Locale): void {
  document.documentElement.lang = locale;
}
