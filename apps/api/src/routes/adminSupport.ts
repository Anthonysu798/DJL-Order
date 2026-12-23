// Support inbox and conversations (specs/09 §5) and the live numbers page (09 §11). Mounted by adminRoutes.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { LiveNumbers, SupportCaseAction, SupportCaseDetail, SupportCaseList, SupportMessageBody, SupportQuery } from "@maple/contracts";
import { actOnSupportCase, getSupportCase, listSupportCases, readLiveNumbers, sendSupportMessage, type AdminDeps } from "@maple/core";
import type { ActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];
const params = z.object({ id: z.uuid() });

export function adminSupportRoutes(app: App, deps: AdminDeps & { readonly env: string }, actorOf: ActorOf): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/live", tags,
    responses: { 200: { description: "Orders, deliveries and problems under way (counts only)", ...json(LiveNumbers) } } }),
  async (c) => c.json(await readLiveNumbers(deps, await actorOf(c)), 200));

  app.openapi(createRoute({ method: "get", path: "/v1/admin/support/cases", tags, request: { query: SupportQuery },
    responses: { 200: { description: "Support cases, most urgent first (no customer words)", ...json(SupportCaseList) } } }),
  async (c) => c.json(await listSupportCases(deps, await actorOf(c), c.req.valid("query")), 200));

  app.openapi(createRoute({ method: "get", path: "/v1/admin/support/cases/{id}", tags, request: { params },
    responses: { 200: { description: "One case with its conversation; contacts masked", ...json(SupportCaseDetail) } } }),
  async (c) => c.json(await getSupportCase(deps, await actorOf(c), c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/admin/support/cases/{id}/messages", tags, request: { params, body: json(SupportMessageBody) },
    responses: { 200: { description: "Case after the message", ...json(SupportCaseDetail) } } }),
  async (c) => {
    const key = idempotencyKey(c);
    return c.json(await sendSupportMessage(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json"), key), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/admin/support/cases/{id}/actions", tags, request: { params, body: json(SupportCaseAction) },
    responses: { 200: { description: "Case after the action", ...json(SupportCaseDetail) } } }),
  async (c) => {
    idempotencyKey(c); // a repeat is refused by expected_version
    return c.json(await actOnSupportCase(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200);
  });
}
