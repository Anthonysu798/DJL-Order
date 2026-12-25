// Admin API (specs/09 §12), exception queue, actions, order timeline, stores and switches. Mounted only when the admin pool is
// configured. A caller without an active platform role gets 404 — the routes look absent (no existence oracle).
// Writes need the session's CSRF token (global middleware) and an Idempotency-Key; every write is audited in core.
import type { AssistantDeps } from "@maple/core";
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, ExceptionAction, ExceptionActionResult, ExceptionList, ExceptionQuery, OrderTimeline, RevealPiiBody, RevealPiiResult } from "@maple/contracts";
import { actOnException, listExceptions, orderTimeline, revealContact, type AdminDeps } from "@maple/core";
import type { ApiConfig } from "../config.ts";
import { adminActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { adminAreaRoutes } from "./adminAreas.ts";
import { adminGrowthRoutes } from "./adminGrowth.ts";
import { adminControlRoutes } from "./adminControl.ts";
import { adminMfaRoutes } from "./adminMfa.ts";
import { adminWaitlistRoutes } from "./waitlist.ts";
import { adminPhotoRoutes } from "./reportPhotos.ts";
import { staffAccessRoutes } from "./staffAccess.ts";
import { adminRefundRoutes } from "./adminRefunds.ts";
import { adminCapabilityRoutes, adminStoreRoutes } from "./adminStores.ts";
import { adminSafetyRoutes } from "./adminSafety.ts";
import { adminSupportRoutes } from "./adminSupport.ts";
import { adminAssistantRoutes } from "./adminAssistant.ts";
import { adminSystemRoutes } from "./adminSystem.ts";
import type { SystemSampler } from "../http/systemSampler.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];
const params = z.object({ id: z.uuid() });

export function adminRoutes(app: App, deps: AdminDeps, services: ApiServices, edge: Pick<ApiConfig, "adminOrigin" | "trustedIpHeader" | "version"> & { readonly system?: SystemSampler | null; readonly assistant?: AssistantDeps["assistant"] }): void {
  const { adminOrigin, trustedIpHeader } = edge;
  const actorOf = adminActorOf(deps, trustedIpHeader);
  app.use("/v1/admin/*", async (c, next) => {
    // 09 §1: the console has its own host and cookie. A code typed on the customer site would leave an ADMIN cookie
    // there, so writes from any other origin find nothing. Browsers always send Origin on writes.
    if (adminOrigin && c.req.method !== "GET" && c.req.header("origin") !== adminOrigin) throw new AppError("NOT_FOUND", "Not found");
    await next();
    c.header("Cache-Control", "no-store");
  });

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
  staffAccessRoutes(app, deps, actorOf);
  adminWaitlistRoutes(app, deps, actorOf);
  adminPhotoRoutes(app, { ...deps, piiKey }, actorOf);
  adminRefundRoutes(app, deps, actorOf);
  adminStoreRoutes(app, deps, actorOf);
  adminSafetyRoutes(app, deps, actorOf);
  adminCapabilityRoutes(app, deps, actorOf);
  adminAreaRoutes(app, deps, actorOf);
  adminGrowthRoutes(app, deps, actorOf);
  adminSupportRoutes(app, { ...deps, env: services.commerce.env }, actorOf);
  adminControlRoutes(app, { ...deps, piiKey }, actorOf);
  adminAssistantRoutes(app, { ...deps, env: services.commerce.env, assistant: edge.assistant ?? null }, actorOf);
  adminSystemRoutes(app, deps, actorOf, { version: edge.version, system: edge.system ?? null });
}
