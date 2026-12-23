// Admin second step (ADM-001): GET /v1/admin/me, and /v1/admin/mfa/* to set up or answer a code or a passkey. Any signed-in
// person with a platform role may call these before the factor exists; everybody else gets 404.
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { AdminMe, PasskeyAdd, PasskeyCheck, PasskeyOptions, TotpCode, TotpSetup } from "@maple/contracts";
import {
  addStaffPasskey, ADMIN_RECENT_AUTH_MS, adminMfaStatus, startStaffPasskey, startStaffPasskeyCheck, verifyStaffPasskey, sessionMayUseAdmin, startAdminTotp, verifyAdminTotp, type AdminMfaDeps,
} from "@maple/core";
import { mfaCaller } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { setSessionCookies } from "../http/sessionCookies.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];

export function adminMfaRoutes(app: App, deps: AdminMfaDeps, services: ApiServices, trustedIpHeader: string | null): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/me", tags,
    responses: { 200: { description: "Role and whether this session may use the admin API", ...json(AdminMe) } } }),
  async (c) => {
    const caller = mfaCaller(c, trustedIpHeader);
    const { role, enrolled, totp, passkeys } = await adminMfaStatus(deps, caller.userId);
    const ready = sessionMayUseAdmin(deps, c.get("session")?.kind ?? "DEVICE") && (enrolled || !deps.requireMfa);
    const left = caller.recentAuthAt ? caller.recentAuthAt.getTime() + ADMIN_RECENT_AUTH_MS - deps.clock.now().getTime() : 0;
    return c.json({ role, enrolled, totp, passkeys, ready, recent_auth_s: Math.max(0, Math.floor(left / 1000)) }, 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/admin/mfa/totp", tags,
    responses: { 200: { description: "New authenticator secret, shown once (needs a sign-in ≤ 5 min old)", ...json(TotpSetup) } } }),
  async (c) => c.json(await startAdminTotp(deps, mfaCaller(c, trustedIpHeader)), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/admin/mfa/verify", tags, request: { body: json(TotpCode) },
    responses: { 204: { description: "Code accepted; the ADMIN session cookie replaces the old one" } } }),
  async (c) => {
    const { sessionHash, ...caller } = mfaCaller(c, trustedIpHeader);
    const r = await verifyAdminTotp(deps, caller, c.req.valid("json").code, sessionHash);
    setSessionCookies(c, services, r, "Strict");
    return c.body(null, 204);
  });
  passkeyRoutes(app, deps, services, trustedIpHeader);
}

function passkeyRoutes(app: App, deps: AdminMfaDeps, services: ApiServices, trustedIpHeader: string | null): void {
  const options = { 200: { description: "Options for the browser's passkey dialog", ...json(PasskeyOptions) } };
  app.openapi(createRoute({ method: "post", path: "/v1/admin/mfa/passkeys/options", tags, responses: options }),
    async (c) => c.json({ options: await startStaffPasskey(deps, mfaCaller(c, trustedIpHeader)) }, 200));

  app.openapi(createRoute({ method: "post", path: "/v1/admin/mfa/passkeys", tags, request: { body: json(PasskeyAdd) },
    responses: { 204: { description: "Passkey saved; the first one also opens the ADMIN session" } } }),
  async (c) => {
    const { sessionHash, ...caller } = mfaCaller(c, trustedIpHeader);
    const session = await addStaffPasskey(deps, caller, c.req.valid("json"), sessionHash);
    if (session) setSessionCookies(c, services, session, "Strict");
    return c.body(null, 204);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/admin/mfa/passkeys/check-options", tags, responses: options }),
    async (c) => c.json({ options: await startStaffPasskeyCheck(deps, mfaCaller(c, trustedIpHeader)) }, 200));

  app.openapi(createRoute({ method: "post", path: "/v1/admin/mfa/passkeys/check", tags, request: { body: json(PasskeyCheck) },
    responses: { 204: { description: "Passkey accepted; the ADMIN session cookie replaces the old one" } } }),
  async (c) => {
    const { sessionHash, ...caller } = mfaCaller(c, trustedIpHeader);
    setSessionCookies(c, services, await verifyStaffPasskey(deps, caller, c.req.valid("json").credential, sessionHash), "Strict");
    return c.body(null, 204);
  });
}
