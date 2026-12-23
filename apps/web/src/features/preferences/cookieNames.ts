// Cookie and header names shared by the proxy, the server reader and the server actions.
export const LOCALE_COOKIE = "maple_locale";
export const THEME_COOKIE = "maple_theme";
/** Set only by proxy.ts from a URL prefix (/fr, /zh, /zh-hant, /en); any client-sent copy is dropped there. */
export const LOCALE_HEADER = "x-maple-locale";
/** Cookie value that turns on the en-XA pseudo-locale, honoured only when MAPLE_PSEUDO_LOCALE=1 outside production. */
export const PSEUDO_LOCALE = "en-XA";
export const LOCALE_COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365;
