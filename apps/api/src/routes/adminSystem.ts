// System health for the console (specs/09 §11a). `/build` is for every staff role: a page that loaded with an older
// commit offers to reload. `/system` is OPS and ADMIN (checked in core): this process, its machine, the database.
import { statfs } from "node:fs/promises";
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { BuildInfo, SystemHealth } from "@maple/contracts";
import { readDatabaseHealth, type AdminDeps } from "@maple/core";
import type { ActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { SystemSampler } from "../http/systemSampler.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];

async function disk(): Promise<SystemHealth["disk"]> {
  try {
    const s = await statfs(process.cwd());
    return { total_bytes: s.blocks * s.bsize, free_bytes: s.bavail * s.bsize };
  } catch { return null; }
}

export function adminSystemRoutes(app: App, deps: AdminDeps, actorOf: ActorOf, edge: { readonly version: string; readonly system: SystemSampler | null }): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/build", tags, responses: { 200: { description: "The commit this API runs", ...json(BuildInfo) } } }),
    async (c) => { await actorOf(c); return c.json({ version: edge.version }, 200); });

  const { system } = edge;
  if (!system) return; // edge-only tests build the app without a sampler
  app.openapi(createRoute({ method: "get", path: "/v1/admin/system", tags, responses: { 200: { description: "Process, machine and database figures (no customer data)", ...json(SystemHealth) } } }),
    async (c) => {
      const db = await readDatabaseHealth(deps, await actorOf(c));
      const { started_at, uptime_s, runtime, ...process } = system.snapshot();
      return c.json({ server_time: deps.clock.now().toISOString(), build: { version: edge.version, started_at, uptime_s, runtime }, ...process, disk: await disk(), ...db }, 200);
    });
}
