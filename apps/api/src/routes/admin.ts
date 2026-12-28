// Admin API (specs/09 §12), exception queue, actions, order timeline, stores and switches. Mounted only when the admin pool is
// configured. A caller without an active platform role gets 404 — the routes look absent (no existence oracle): once at
// the door for every path under /v1/admin (http/adminGate.ts), and again in each handler.
// Writes need the session's CSRF token (global middleware) and an Idempotency-Key; every write is audited in core.
import type { AssistantDeps } from "@maple/core";
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { ExceptionAction, ExceptionActionResult, ExceptionList, ExceptionQuery, OrderTimeline, RevealPiiBody, RevealPiiResult } from "@maple/contracts";
import { actOnException, listExceptions, orderTimeline, revealContact, type AdminDeps } from "@maple/core";
import { adminActorOf } from "../http/adminActor.ts";
import { adminGate, type AdminEdge } from "../http/adminGate.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { adminAreaRoutes } from "./adminAreas.ts";
import { adminGrowthRoutes } from "./adminGrowth.ts";
import { adminControlRoutes } from "./adminControl.ts";
import { adminMfaRoutes } from "./adminMfa.ts";
import { adminSessionRoutes } from "./adminSessions.ts";
import { adminWaitlistRoutes } from "./waitlist.ts";
import { adminPhotoRoutes } from "./reportPhotos.ts";
import { staffAccessRoutes } from "./staffAccess.ts";
import { adminRefundRoutes } from "./adminRefunds.ts";
import { adminCapabilityRoutes, adminStoreRoutes } from "./adminStores.ts";
import { adminSafetyRoutes } from "./adminSafety.ts";
import { adminSupportRoutes } from "./adminSupport.ts";
import { adminAssistantRoutes } from "./adminAssistant.ts";
import { adminAssistantOpsRoutes } from "./adminAssistantOps.ts";
import { adminSystemRoutes } from "./adminSystem.ts";
import { adminNoticeRoutes } from "./adminNotices.ts";
import type { SystemSampler } from "../http/systemSampler.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];
const params = z.object({ id: z.uuid() });

/** What the console's own pages need from the process besides the gate's settings. */
type ConsoleEdge = AdminEdge & { readonly version: string; readonly system?: SystemSampler | null; readonly assistant?: AssistantDeps["assistant"] };

export function adminRoutes(app: App, deps: AdminDeps, services: ApiServices, edge: ConsoleEdge): void {
  const { trustedIpHeader } = edge;
  const actorOf = adminActorOf(deps, trustedIpHeader);
  app.use("/v1/admin/*", adminGate(deps, services, edge));

  app.openapi(createRoute({ method: "get", path: "/v1/admin/exceptions", tags, request: { query: ExceptionQuery },
    responses: { 200: { description: "Exception queue, by severity then age", ...json(ExceptionList) } } }),
  async (c) => c.json(await listExceptions(deps, await actorOf(c), c.req.valid("query").status), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/admin/exceptions/{id}/actions", tags,
    request: { params, body: json(ExceptionAction) },
    responses: { 200: { description: "Exception after the action", ...json(ExceptionActionResult) } } }),
  async (c) => {
    idempotencyKey(c);
    const actor = await actorOf(c);
    return c.json(await actOnException(deps, actor, c.req.valid("param").id, c.req.valid("json")), 200);
  });

  app.openapi(createRoute({ method: "get", path: "/v1/admin/orders/{id}/timeline", tags, request: { params },
    responses: { 200: { description: "Order timeline (no PII)", ...json(OrderTimeline) } } }),
  async (c) => c.json(await orderTimeline(deps, await actorOf(c), c.req.valid("param").id), 200));
  const { piiKey, crypto, policy } = services;

  app.openapi(createRoute({ method: "post", path: "/v1/admin/orders/{id}/reveal-pii", tags, request: { params, body: json(RevealPiiBody) },
    responses: { 200: { description: "One contact detail; audited with the reason", ...json(RevealPiiResult) } } }),
  async (c) => {
    idempotencyKey(c);
    return c.json(await revealContact({ ...deps, piiKey }, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200);
  });
  adminMfaRoutes(app, { ...deps, piiKey, crypto, policy, passkeys: services.passkeys }, services, trustedIpHeader);
  staffAccessRoutes(app, { ...deps, crypto }, actorOf);
  adminSessionRoutes(app, deps, services, actorOf);
  adminWaitlistRoutes(app, deps, actorOf);
  adminPhotoRoutes(app, { ...deps, piiKey }, actorOf);
  adminRefundRoutes(app, deps, actorOf);
  adminStoreRoutes(app, deps, actorOf);
  adminSafetyRoutes(app, deps, actorOf);
  adminCapabilityRoutes(app, deps, actorOf);
  adminAreaRoutes(app, deps, actorOf);
  adminGrowthRoutes(app, deps, actorOf);
  adminSupportRoutes(app, { ...deps, env: services.commerce.env }, actorOf);
  adminControlRoutes(app, { ...deps, piiKey, env: services.commerce.env }, actorOf);
  adminAssistantRoutes(app, { ...deps, env: services.commerce.env, assistant: edge.assistant ?? null }, actorOf);
  adminSystemRoutes(app, deps, actorOf, { version: edge.version, system: edge.system ?? null });
  adminNoticeRoutes(app, deps, actorOf);
  adminAssistantOpsRoutes(app, deps, actorOf, edge);
}
