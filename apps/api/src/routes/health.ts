// Liveness and readiness probes (specs/13). Readiness checks the database; liveness never does.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import type { ApiVariables } from "../http/middleware/index.ts";

const Health = z.object({ ok: z.boolean(), version: z.string().optional() }).openapi("Health");

export function healthRoutes(app: OpenAPIHono<{ Variables: ApiVariables }>, deps: { version: string; ready: () => Promise<boolean> }): void {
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
    async (c) => ((await deps.ready()) ? c.json({ ok: true }, 200) : c.json({ ok: false }, 503)),
  );
}
