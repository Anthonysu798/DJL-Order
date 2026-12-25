// The console's assistant (specs/09 §9a). ADMIN only (checked in core), behind the switch `ops.ai_assistant`.
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { AssistantAnswer, AssistantAsk, AssistantStatus } from "@maple/contracts";
import { askAssistant, readAssistantStatus, type AssistantDeps } from "@maple/core";
import type { ActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];

export function adminAssistantRoutes(app: App, deps: AssistantDeps, actorOf: ActorOf): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/assistant", tags, responses: { 200: { description: "Whether the assistant can be asked", ...json(AssistantStatus) } } }),
    async (c) => c.json(await readAssistantStatus(deps, await actorOf(c)), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/admin/assistant/ask", tags, request: { body: { required: true, ...json(AssistantAsk) } },
    responses: { 200: { description: "An answer written from the live figures. Nothing is stored", ...json(AssistantAnswer) } } }),
    async (c) => c.json(await askAssistant(deps, await actorOf(c), c.req.valid("json")), 200));
}
