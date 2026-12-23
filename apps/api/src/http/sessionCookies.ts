// The session cookie is httpOnly; the CSRF cookie is readable so the web app can echo it in X-CSRF-Token (SEC-013).
import { randomBytes } from "node:crypto";
import type { Context } from "hono";
import { setCookie } from "hono/cookie";
import { CSRF_COOKIE, SESSION_COOKIE } from "./middleware/index.ts";
import type { ApiServices } from "./services.ts";

/** Admin sessions use SameSite=Strict (09 §1); customer and merchant ones Lax, so links from email keep them signed in. */
export function setSessionCookies(c: Context, services: Pick<ApiServices, "clock" | "secureCookies">, s: { token: string; expiresAt: Date }, sameSite: "Lax" | "Strict"): void {
  const maxAge = Math.floor((s.expiresAt.getTime() - services.clock.now().getTime()) / 1000);
  const common = { path: "/", secure: services.secureCookies, sameSite, maxAge };
  setCookie(c, SESSION_COOKIE, s.token, { ...common, httpOnly: true });
  setCookie(c, CSRF_COOKIE, randomBytes(32).toString("base64url"), { ...common, httpOnly: false });
}
