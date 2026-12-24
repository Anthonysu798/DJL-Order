// A restaurant's food-safety stop (08 §5, EC-243) and its permits (05 §5, EC-245). Registered after merchantStoreRoutes,
// whose /v1/merchant/* middleware supplies the caller's memberships. Stops are written by a service on the app_system pool.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, HandInPermitBody, StartStopBody, StorePermits, StoreStop } from "@maple/contracts";
import { getPermits, getStoreStop, handInPermit, stopStore, type MerchantActor } from "@maple/core";
import type { Context } from "hono";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
type Ctx = Context<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const params = z.object({ id: z.uuid() });
const tags = ["merchant"];

export function storeSafetyRoutes(app: App, services: ApiServices): void {
  const actor = (c: Ctx): MerchantActor => c.get("merchant").actor;
  const system = () => {
    if (!services.admin) throw new AppError("PROVIDER_UNAVAILABLE", "This is not set up yet. Pause the store and call DJL Order.");
    return services.admin;
  };
  const stop = { path: "/v1/merchant/stores/{id}/stop", tags, responses: { 200: { description: "Whether the store is stopped for food safety", ...json(StoreStop) } } };
  app.openapi(createRoute({ ...stop, method: "get", request: { params } }),
    async (c) => c.json(await getStoreStop(system(), actor(c), c.req.valid("param").id), 200));
  app.openapi(createRoute({ ...stop, method: "post", request: { params, body: json(StartStopBody) } }), // MANAGER+; only staff lift it
    async (c) => c.json(await stopStore(system(), actor(c), c.req.valid("param").id, c.req.valid("json"), idempotencyKey(c)), 200));

  const permits = { path: "/v1/merchant/stores/{id}/permits", tags, responses: { 200: { description: "Food licence and driver insurance", ...json(StorePermits) } } };
  app.openapi(createRoute({ ...permits, method: "get", request: { params } }),
    async (c) => c.json(await getPermits(services, actor(c), c.req.valid("param").id), 200));
  app.openapi(createRoute({ ...permits, method: "post", request: { params, body: json(HandInPermitBody) } }), // OWNER
    async (c) => {
      idempotencyKey(c); // a repeat finds the one that is waiting
      return c.json(await handInPermit(services, actor(c), c.req.valid("param").id, c.req.valid("json")), 200);
    });
}
