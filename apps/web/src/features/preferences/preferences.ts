// Locale and theme preferences, read on the server so the first paint is correct (no inline script, CSP stays strict).
// Order (07 §8): URL prefix (via proxy header) > cookie (explicit choice) > Accept-Language > en-CA. The account locale is
// written on every explicit change, so it lands in the cookie for the browser that made it.
import { cookies, headers } from "next/headers";
import { resolveLocale, type Locale } from "@maple/i18n";
import { LOCALE_COOKIE, LOCALE_HEADER, PSEUDO_LOCALE, THEME_COOKIE } from "./cookieNames.ts";

export type ThemePreference = "light" | "dark" | "system";

export interface Preferences {
  readonly locale: Locale;
  readonly theme: ThemePreference;
  /** The address itself names the language (/fr/…). */
  readonly prefixed: boolean;
  /** en-XA pseudo-localization (QA only). */
  readonly pseudo: boolean;
}

const pseudoAllowed = () => process.env.NODE_ENV !== "production" && process.env.MAPLE_PSEUDO_LOCALE === "1";

export async function readPreferences(): Promise<Preferences> {
  const jar = await cookies();
  const h = await headers();
  const cookieLocale = jar.get(LOCALE_COOKIE)?.value ?? null;
  const pseudo = cookieLocale === PSEUDO_LOCALE && pseudoAllowed();
  const prefix = h.get(LOCALE_HEADER);
  const locale = resolveLocale({ prefix, cookie: pseudo ? "en-CA" : cookieLocale, acceptLanguage: h.get("accept-language") });
  const rawTheme = jar.get(THEME_COOKIE)?.value;
  const theme: ThemePreference = rawTheme === "light" || rawTheme === "dark" ? rawTheme : "system";
  return { locale, theme, pseudo, prefixed: prefix !== null };
}
