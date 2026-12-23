// CSRF for cookie-session requests (specs/08 §10): double-submit token. Unsafe methods carrying our session cookie
// must send `X-CSRF-Token` equal to the `__Host-maple_csrf` cookie, and an allowed Origin. Bearer/webhook calls carry
// no session cookie and are not affected.
import { timingSafeEqual } from "node:crypto";
import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { sendError } from "./errors.ts";
import type { ApiVariables } from "./requestContext.ts";

export const SESSION_COOKIE = "__Host-maple_session";
export const CSRF_COOKIE = "__Host-maple_csrf";
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

export function csrf(allowedOrigins: readonly string[]): MiddlewareHandler<{ Variables: ApiVariables }> {
  return async (c, next) => {
    if (SAFE.has(c.req.method) || !getCookie(c, SESSION_COOKIE)) return next();
    const origin = c.req.header("origin");
    const cookie = getCookie(c, CSRF_COOKIE) ?? "";
    const header = c.req.header("x-csrf-token") ?? "";
    const tokenOk = cookie.length >= 32 && cookie.length === header.length && timingSafeEqual(Buffer.from(cookie), Buffer.from(header));
    if (!origin || !allowedOrigins.includes(origin) || !tokenOk) {
      return sendError(c, "CSRF_FAILED", "Refresh the page and try again.");
    }
    return next();
  };
}
