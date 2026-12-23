// Baseline headers for a JSON API (specs/10). The web app sets its own CSP for pages.
import type { MiddlewareHandler } from "hono";

export function securityHeaders(production: boolean): MiddlewareHandler {
  return async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
    c.header("Cache-Control", c.res.headers.get("Cache-Control") ?? "no-store");
    // A route that serves something other than JSON (a report's photo) sets stricter ones; keep them.
    c.header("Content-Security-Policy", c.res.headers.get("Content-Security-Policy") ?? "default-src 'none'; frame-ancestors 'none'");
    c.header("Cross-Origin-Resource-Policy", c.res.headers.get("Cross-Origin-Resource-Policy") ?? "same-site");
    if (production) c.header("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  };
}
