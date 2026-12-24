// Public surface of the preferences feature (server-only reader + cookie names).
export { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE_S, LOCALE_HEADER, PSEUDO_LOCALE } from "./cookieNames.ts";
export { localizedTitle } from "./pageTitle.ts";
export { readPreferences, type Preferences } from "./preferences.ts";
export { AREA_HEADER, areaOf, CUSTOMER_NAMESPACES, LANDING_NAMESPACES, SERVER_ONLY_NAMESPACES } from "./areas.ts";
