// Opening and closing places (specs/09 §3.4, §12). Mounted by adminRoutes; writes need CSRF and an Idempotency-Key, and
// a repeat is refused by expected_version.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AreaChange, AreaCheckChange, AreaCityChange, AreaImpact, AreaImpactQuery, AreaList, ProvinceWire } from "@maple/contracts";
import { areaImpact, listAreas, setAreaCheck, setCity, setProvince, type AdminDeps } from "@maple/core";
import type { ActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];
const params = z.object({ province: ProvinceWire });
const list = (description: string) => ({ 200: { description, ...json(AreaList) } });

export function adminAreaRoutes(app: App, deps: AdminDeps, actorOf: ActorOf): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/areas", tags, responses: list("Provinces, their checklists and cities (OPS+)") }),
    async (c) => c.json(await listAreas(deps, await actorOf(c)), 200));

  app.openapi(createRoute({ method: "get", path: "/v1/admin/areas/impact", tags, request: { query: AreaImpactQuery },
    responses: { 200: { description: "Restaurants and open carts a change would touch", ...json(AreaImpact) } } }),
  async (c) => c.json(await areaImpact(deps, await actorOf(c), c.req.valid("query")), 200));

  app.openapi(createRoute({ method: "put", path: "/v1/admin/areas/{province}", tags, request: { params, body: json(AreaChange) },
    responses: list("Every place after the change (OPS may only close)") }),
  async (c) => {
    idempotencyKey(c);
    return c.json(await setProvince(deps, await actorOf(c), c.req.valid("param").province, c.req.valid("json")), 200);
  });

  app.openapi(createRoute({ method: "put", path: "/v1/admin/areas/{province}/cities", tags, request: { params, body: json(AreaCityChange) },
    responses: list("Every place after the change (OPS may only close)") }),
  async (c) => {
    idempotencyKey(c);
    return c.json(await setCity(deps, await actorOf(c), c.req.valid("param").province, c.req.valid("json")), 200);
  });

  app.openapi(createRoute({ method: "put", path: "/v1/admin/areas/{province}/checklist", tags, request: { params, body: json(AreaCheckChange) },
    responses: list("Every place after one check was ticked or taken back (ADMIN)") }),
  async (c) => {
    idempotencyKey(c);
    return c.json(await setAreaCheck(deps, await actorOf(c), c.req.valid("param").province, c.req.valid("json")), 200);
  });
}
