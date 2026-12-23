// The host decides theme and language (ui/initialize hostContext); the document follows so CSS tokens, :lang(zh)
// rules and screen readers all agree. With no host theme the OS preference applies (tokens.css).
import type { Locale } from "@maple/i18n/agent";

export function applyDocument(locale: Locale, theme: "light" | "dark" | null): void {
  const root = document.documentElement;
  root.lang = locale;
  if (theme) root.dataset.theme = theme;
  else delete root.dataset.theme;
}
