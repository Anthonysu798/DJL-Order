// Liveness and readiness probes (specs/13). Readiness checks the database; liveness never does.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import type { ApiVariables } from "../http/middleware/index.ts";

const Health = z.object({ ok: z.boolean(), version: z.string().optional(), /** Switches that are on while their feature can't work here (systemLogin.ts). */ not_working: z.array(z.string()).optional() }).openapi("Health");

export function healthRoutes(app: OpenAPIHono<{ Variables: ApiVariables }>, deps: { version: string; ready: () => Promise<boolean>; notWorking?: () => Promise<readonly string[]> }): void {
  app.openapi(
    createRoute({ method: "get", path: "/healthz", tags: ["ops"], responses: { 200: { description: "Process is up", content: { "application/json": { schema: Health } } } } }),
    (c) => c.json({ ok: true, version: deps.version }, 200),
  );
  app.openapi(
    createRoute({
      method: "get", path: "/readyz", tags: ["ops"],
      responses: {
        200: { description: "Dependencies reachable", content: { "application/json": { schema: Health } } },
        503: { description: "Not ready", content: { "application/json": { schema: Health } } },
      },
    }),
    async (c) => {
      if (!(await deps.ready())) return c.json({ ok: false }, 503);
      const notWorking = await deps.notWorking?.() ?? [];
      return c.json({ ok: true, ...(notWorking.length > 0 ? { not_working: [...notWorking] } : {}) }, 200);
    },
  );
}
