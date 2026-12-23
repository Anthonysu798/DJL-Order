// Store review and kill switches (specs/09 §2, §3, §12). Mounted by adminRoutes; writes need CSRF and an Idempotency-Key
// (a repeat of a store action is refused by expected_version; setting a switch twice is the same switch).
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  AdminStoreAction, AdminStoreDetail, AdminStoreList, AdminStoreQuery, CapabilityChange, CapabilityImpact, CapabilityImpactQuery, CapabilityKey, CapabilityList,
} from "@maple/contracts";
import { actOnStore, capabilityImpact, getAdminStore, listAdminStores, listCapabilities, setCapability, type AdminDeps } from "@maple/core";
import type { ActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];
const params = z.object({ id: z.uuid() });

export function adminStoreRoutes(app: App, deps: AdminDeps, actorOf: ActorOf): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/stores", tags, request: { query: AdminStoreQuery },
    responses: { 200: { description: "Stores by status, oldest submission first (OPS+)", ...json(AdminStoreList) } } }),
  async (c) => c.json(await listAdminStores(deps, await actorOf(c), c.req.valid("query").status), 200));

  app.openapi(createRoute({ method: "get", path: "/v1/admin/stores/{id}", tags, request: { params },
    responses: { 200: { description: "Review detail and go-live checklist (OPS+)", ...json(AdminStoreDetail) } } }),
  async (c) => c.json(await getAdminStore(deps, await actorOf(c), c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/admin/stores/{id}/actions", tags, request: { params, body: json(AdminStoreAction) },
    responses: { 200: { description: "Store after the action", ...json(AdminStoreDetail) } } }),
  async (c) => {
    idempotencyKey(c);
    return c.json(await actOnStore(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200);
  });
}

export function adminCapabilityRoutes(app: App, deps: AdminDeps, actorOf: ActorOf): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/capabilities", tags,
    responses: { 200: { description: "Kill switches and their scopes (OPS+)", ...json(CapabilityList) } } }),
  async (c) => c.json(await listCapabilities(deps, await actorOf(c)), 200));

  app.openapi(createRoute({ method: "get", path: "/v1/admin/capabilities/impact", tags, request: { query: CapabilityImpactQuery },
    responses: { 200: { description: "How many live stores a scope covers", ...json(CapabilityImpact) } } }),
  async (c) => c.json(await capabilityImpact(deps, await actorOf(c), c.req.valid("query")), 200));

  app.openapi(createRoute({ method: "put", path: "/v1/admin/capabilities/{key}", tags, request: { params: z.object({ key: CapabilityKey }), body: json(CapabilityChange) },
    responses: { 200: { description: "All switches after the change (OPS may only turn off)", ...json(CapabilityList) } } }),
  async (c) => {
    idempotencyKey(c);
    return c.json(await setCapability(deps, await actorOf(c), c.req.valid("param").key, c.req.valid("json")), 200);
  });
}
