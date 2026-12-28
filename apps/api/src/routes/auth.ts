// POST /v1/auth/otp/start · /v1/auth/otp/verify · /v1/auth/sign-out (SEC-013/SEC-014).
// The session cookie is httpOnly; the CSRF cookie is readable so the web app can echo it in X-CSRF-Token.
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, OtpStartRequest, OtpStartResponse, OtpVerifyRequest, SetLocaleRequest } from "@maple/contracts";
import { endSession, setUserLocale, signOutStaff, startSignIn, verifySignIn } from "@maple/core";
import { deleteCookie } from "hono/cookie";
import { CSRF_COOKIE, SESSION_COOKIE, type ApiVariables } from "../http/middleware/index.ts";
import { clientIp, visitorOf } from "../http/clientIp.ts";
import type { ApiServices } from "../http/services.ts";
import { sessionDevice } from "../http/sessionDevice.ts";
import { setSessionCookies } from "../http/sessionCookies.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });

export function authRoutes(app: App, services: ApiServices, trustedIpHeader: string | null): void {
  app.openapi(
    createRoute({ method: "post", path: "/v1/auth/otp/start", tags: ["auth"], request: { body: json(OtpStartRequest) },
      responses: { 200: { description: "Code sent if the account exists", ...json(OtpStartResponse) } } }),
    async (c) => {
      const body = c.req.valid("json");
      const r = await startSignIn(services, services.policy, { email: body.email, purpose: body.purpose, locale: body.locale, visitor: visitorOf(c, trustedIpHeader) });
      return c.json({ challenge_id: r.challengeId, expires_at: r.expiresAt.toISOString() }, 200);
    },
  );
  app.openapi(
    createRoute({ method: "post", path: "/v1/auth/otp/verify", tags: ["auth"], request: { body: json(OtpVerifyRequest) },
      responses: { 204: { description: "Signed in; session cookie set" } } }),
    async (c) => {
      const body = c.req.valid("json");
      const p = body.sign_up;
      const signUp = p ? { email: p.email, firstName: p.first_name, lastName: p.last_name, locale: p.locale } : undefined;
      const r = await verifySignIn(services, services.policy, { challengeId: body.challenge_id, code: body.code, kind: body.surface, signUp, device: sessionDevice(c, trustedIpHeader), visitor: visitorOf(c, trustedIpHeader) });
      setSessionCookies(c, services, r, "Lax");
      return c.body(null, 204);
    },
  );
  app.openapi(
    createRoute({ method: "put", path: "/v1/auth/locale", tags: ["auth"], request: { body: json(SetLocaleRequest) },
      responses: { 204: { description: "Account language saved" } } }),
    async (c) => {
      const session = c.get("session");
      if (!session) throw new AppError("SIGN_IN_REQUIRED", "Sign in to continue");
      // A shared counter tablet (DEVICE) changes only its own cookie, never the owner's account language.
      if (session.kind !== "DEVICE") await setUserLocale(services.pool, session.userId, c.req.valid("json").locale, services.clock.now());
      return c.body(null, 204);
    },
  );
  app.openapi(
    createRoute({ method: "post", path: "/v1/auth/sign-out", tags: ["auth"], responses: { 204: { description: "Signed out" } } }),
    async (c) => {
      const hash = c.get("sessionHash");
      // 09 §1: a member of staff signing out is on the audit log, written with the change. Everyone else ends their own row.
      const staff = hash && services.admin ? await signOutStaff(services.admin, hash, { requestId: c.get("requestId"), ip: clientIp(c, trustedIpHeader) }) : false;
      if (hash && !staff) await endSession(services, hash);
      deleteCookie(c, SESSION_COOKIE, { path: "/", secure: services.secureCookies });
      deleteCookie(c, CSRF_COOKIE, { path: "/", secure: services.secureCookies });
      return c.body(null, 204);
    },
  );
}
