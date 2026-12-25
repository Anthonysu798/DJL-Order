// A member of staff's own sessions (09 §1, SEC-013): where they are signed in, ending one, ending all the others.
// Any staff role; never a colleague's. Writes are audited in core (`session.revoke`, `session.revoke_others`).
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, StaffSessionList, StaffSessionsRevoked } from "@maple/contracts";
import { listMySessions, revokeMySession, revokeOtherSessions, type AdminDeps } from "@maple/core";
import { deleteCookie } from "hono/cookie";
import type { ActorOf, AdminCtx } from "../http/adminActor.ts";
import { CSRF_COOKIE, SESSION_COOKIE, type ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const params = z.object({ id: z.uuid() });
const tags = ["admin"];

/** actorOf already answered 404 without a session, so this is only for the type. */
function currentHash(c: AdminCtx): string {
  const hash = c.get("sessionHash");
  if (!hash) throw new AppError("NOT_FOUND", "Not found");
  return hash;
}

export function adminSessionRoutes(app: App, deps: AdminDeps, services: Pick<ApiServices, "secureCookies">, actorOf: ActorOf): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/sessions", tags,
    responses: { 200: { description: "The caller's own sessions that still work, newest first", ...json(StaffSessionList) } } }),
  async (c) => {
    const actor = await actorOf(c);
    return c.json({ sessions: await listMySessions(deps, actor, currentHash(c)) }, 200);
  });

  app.openapi(createRoute({ method: "delete", path: "/v1/admin/sessions/{id}", tags, request: { params },
    responses: { 204: { description: "Session ended. Ending the one in use also clears its cookies. Not the caller's → 404" } } }),
  async (c) => {
    const actor = await actorOf(c);
    const { current } = await revokeMySession(deps, actor, c.req.valid("param").id, currentHash(c));
    if (current) {
      deleteCookie(c, SESSION_COOKIE, { path: "/", secure: services.secureCookies });
      deleteCookie(c, CSRF_COOKIE, { path: "/", secure: services.secureCookies });
    }
    return c.body(null, 204);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/admin/sessions/revoke-others", tags,
    responses: { 200: { description: "Every other session of the caller is ended", ...json(StaffSessionsRevoked) } } }),
  async (c) => {
    const actor = await actorOf(c);
    return c.json(await revokeOtherSessions(deps, actor, currentHash(c)), 200);
  });
}
