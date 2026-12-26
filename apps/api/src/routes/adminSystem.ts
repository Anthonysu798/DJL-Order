// System health for the console (specs/09 §11a). `/build` is for every staff role: a page that loaded with an older
// commit offers to reload. `/system` is OPS and ADMIN (checked in core; any other role gets 404): this process, its
// machine, the database, and every process that reported in the last hour.
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { BuildInfo, SystemHealth } from "@maple/contracts";
import { readDatabaseHealth, readDisk, readFleetHealth, type AdminDeps } from "@maple/core";
import type { ActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { SystemSampler } from "../http/systemSampler.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];

export function adminSystemRoutes(app: App, deps: AdminDeps, actorOf: ActorOf, edge: { readonly version: string; readonly system: SystemSampler | null }): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/build", tags, responses: { 200: { description: "The commit this API runs", ...json(BuildInfo) } } }),
    async (c) => { await actorOf(c); return c.json({ version: edge.version }, 200); });
  // Edge-only tests build the app without a sampler.
  if (edge.system) systemHealthRoute(app, deps, actorOf, { version: edge.version, system: edge.system });
}

/** On its own so an HTTP test can mount it on an app that was built without a sampler (testkit.ts). */
export function systemHealthRoute(app: App, deps: AdminDeps, actorOf: ActorOf, edge: { readonly version: string; readonly system: SystemSampler }): void {
  const { system } = edge;
  app.openapi(createRoute({ method: "get", path: "/v1/admin/system", tags, responses: { 200: { description: "Process, machine and database figures, and every running instance (no customer data)", ...json(SystemHealth) } } }),
    async (c) => {
      const actor = await actorOf(c);
      const fleet = await readFleetHealth(deps, actor); // first: it answers 404 to a role that may not see this page
      const db = await readDatabaseHealth(deps, actor);
      const { started_at, uptime_s, runtime, ...process } = system.snapshot();
      return c.json({ server_time: deps.clock.now().toISOString(), build: { version: edge.version, started_at, uptime_s, runtime }, ...process, disk: await readDisk(), ...db,
        instance_id: system.instanceId ?? null, fleet }, 200);
    });
}
