// Where the REST API (apps/api) listens. The browser never calls it directly: next.config rewrites /v1/* to it,
// so session cookies stay first-party and CSRF origin checks see this site's origin.
export const API_ORIGIN = process.env.MAPLE_API_ORIGIN ?? "http://127.0.0.1:4000";
export const SESSION_COOKIE = "__Host-maple_session";
export const CSRF_COOKIE = "__Host-maple_csrf";
