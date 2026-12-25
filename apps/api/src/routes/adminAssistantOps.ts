// The scheduled half of the assistant, as the console sees it (specs/09 §9): the suggestion written for an exception
// or for the report behind a support case, putting it away, carrying its step out, and the month's token count.
// Roles are checked in core. "Apply" takes the exception action itself and runs it as the person who pressed it.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AssistantBudget, SuggestionApplied, SuggestionApply, SuggestionRead } from "@maple/contracts";
import { applySuggestion, dismissSuggestion, readAssistantBudget, readCaseSuggestion, readSuggestion, type AdminDeps } from "@maple/core";
import type { ActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];
const params = z.object({ id: z.uuid() });

/** `version` is asked for only so the console's settings (the whole config, as buildApp passes it) fit this shape. */
export interface AssistantOpsEdge { readonly version: string; readonly assistantMonthlyTokens?: number }

export function adminAssistantOpsRoutes(app: App, deps: AdminDeps, actorOf: ActorOf, edge: AssistantOpsEdge): void {
  const budget = edge.assistantMonthlyTokens === undefined ? {} : { monthlyTokenBudget: edge.assistantMonthlyTokens };

  app.openapi(createRoute({ method: "get", path: "/v1/admin/exceptions/{id}/suggestion", tags, request: { params },
    responses: { 200: { description: "The assistant's newest suggestion for this item, or none", ...json(SuggestionRead) } } }),
  async (c) => c.json(await readSuggestion(deps, await actorOf(c), c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "get", path: "/v1/admin/support/cases/{id}/suggestion", tags, request: { params },
    responses: { 200: { description: "The suggestion for the queue item behind this report, or none", ...json(SuggestionRead) } } }),
  async (c) => c.json(await readCaseSuggestion(deps, await actorOf(c), c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/admin/assistant/suggestions/{id}/dismiss", tags, request: { params },
    responses: { 200: { description: "Put away; kept in the run log", ...json(SuggestionRead) } } }),
  async (c) => {
    idempotencyKey(c);
    return c.json(await dismissSuggestion(deps, await actorOf(c), c.req.valid("param").id), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/admin/assistant/suggestions/{id}/apply", tags, request: { params, body: { required: true, ...json(SuggestionApply) } },
    responses: { 200: { description: "The exception after the person's own action", ...json(SuggestionApplied) } } }),
  async (c) => {
    idempotencyKey(c);
    return c.json(await applySuggestion(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200);
  });

  app.openapi(createRoute({ method: "get", path: "/v1/admin/assistant/budget", tags,
    responses: { 200: { description: "This month's tokens against the allowance", ...json(AssistantBudget) } } }),
  async (c) => c.json(await readAssistantBudget({ ...deps, ...budget }, await actorOf(c)), 200));
}
