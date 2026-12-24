// Food-safety stops and permits, staff side (09 §2, §12). Mounted by adminRoutes; every write needs CSRF and an
// Idempotency-Key and is audited in core.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AdminStoreDetail, AffectedPage, AffectedQuery, AffectedReviewBody, PermitReviewBody, StartStopBody, StopAction } from "@maple/contracts";
import { actOnStop, listAffected, reviewAffected, reviewPermit, startStop, type AdminDeps } from "@maple/core";
import type { ActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];
const params = z.object({ id: z.uuid() });
const store = { 200: { description: "Store after the action", ...json(AdminStoreDetail) } };
const Counts = z.object({ affected: z.number().int(), reviewed: z.number().int() });

export function adminSafetyRoutes(app: App, deps: AdminDeps, actorOf: ActorOf): void {
  app.openapi(createRoute({ method: "post", path: "/v1/admin/stores/{id}/stops", tags, request: { params, body: json(StartStopBody) }, responses: store }),
    async (c) => c.json(await startStop(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json"), idempotencyKey(c)), 200));

  app.openapi(createRoute({ method: "get", path: "/v1/admin/stops/{id}/orders", tags, request: { params, query: AffectedQuery },
    responses: { 200: { description: "Orders the stop may affect, newest first (OPS+)", ...json(AffectedPage) } } }),
  async (c) => c.json(await listAffected(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("query").after ?? null), 200));

  app.openapi(createRoute({ method: "put", path: "/v1/admin/stops/{id}/orders/{order_id}", tags,
    request: { params: z.object({ id: z.uuid(), order_id: z.uuid() }), body: json(AffectedReviewBody) },
    responses: { 200: { description: "How many orders have an outcome", ...json(Counts) } } }),
  async (c) => {
    idempotencyKey(c); // setting the same outcome twice is the same outcome
    const p = c.req.valid("param");
    return c.json(await reviewAffected(deps, await actorOf(c), p.id, p.order_id, c.req.valid("json")), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/admin/stops/{id}/actions", tags, request: { params, body: json(StopAction) }, responses: store }),
    async (c) => { idempotencyKey(c); return c.json(await actOnStop(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200); });

  app.openapi(createRoute({ method: "post", path: "/v1/admin/permits/{id}/actions", tags, request: { params, body: json(PermitReviewBody) }, responses: store }),
    async (c) => { idempotencyKey(c); return c.json(await reviewPermit(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200); });
}
