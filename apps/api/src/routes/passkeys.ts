// Passkeys for restaurant people (SEC-014): sign in with one, and manage your own.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, PasskeyAdd, PasskeyCheck, PasskeyList, PasskeyOptions } from "@maple/contracts";
import { addPasskey, listPasskeys, passkeySignInOptions, removePasskey, signInWithPasskey, startPasskey } from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { sessionDevice } from "../http/sessionDevice.ts";
import { setSessionCookies } from "../http/sessionCookies.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["auth"];

/** A counter tablet is shared: it never makes or lists its manager's passkeys (08 §7a). */
function owner(c: { get(key: "session"): ApiVariables["session"] }): { userId: string; recentAuthAt: Date } {
  const s = c.get("session");
  if (!s || s.kind === "DEVICE") throw new AppError("SIGN_IN_REQUIRED", "Sign in to continue");
  return s;
}

export function passkeyRoutes(app: App, services: ApiServices, trustedIpHeader: string | null): void {
  const options = { 200: { description: "Options for the browser's passkey dialog", ...json(PasskeyOptions) } };
  app.openapi(createRoute({ method: "post", path: "/v1/auth/passkey/options", tags, responses: options }),
    async (c) => c.json({ options: await passkeySignInOptions(services) }, 200));
  app.openapi(createRoute({ method: "post", path: "/v1/auth/passkey/verify", tags, request: { body: json(PasskeyCheck) },
    responses: { 204: { description: "Signed in to the dashboard; session cookie set" } } }),
  async (c) => {
    setSessionCookies(c, services, await signInWithPasskey(services, services.policy, c.req.valid("json").credential, sessionDevice(c, trustedIpHeader)), "Lax");
    return c.body(null, 204);
  });

  const mine = { 200: { description: "This person's passkeys", ...json(PasskeyList) } };
  app.openapi(createRoute({ method: "get", path: "/v1/auth/passkeys", tags, responses: mine }),
    async (c) => c.json({ passkeys: await listPasskeys(services, owner(c).userId) }, 200));
  app.openapi(createRoute({ method: "post", path: "/v1/auth/passkeys/options", tags, responses: options }),
    async (c) => c.json({ options: await startPasskey(services, owner(c)) }, 200));
  app.openapi(createRoute({ method: "post", path: "/v1/auth/passkeys", tags, request: { body: json(PasskeyAdd) }, responses: mine }),
    async (c) => c.json({ passkeys: await addPasskey(services, owner(c), c.req.valid("json")) }, 200));
  app.openapi(createRoute({ method: "delete", path: "/v1/auth/passkeys/{id}", tags, request: { params: z.object({ id: z.uuid() }) }, responses: mine }),
    async (c) => c.json({ passkeys: await removePasskey(services, owner(c), c.req.valid("param").id) }, 200));
}
