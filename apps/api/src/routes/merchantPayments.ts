// "Get paid" and Finance (specs/04 §2, MRC-010): readiness, connect (step-up), Connect embedded-component sessions.
// Owner only (core re-checks); registered after merchantStoreRoutes, whose /v1/merchant/* middleware loads memberships.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AccountSessionBody, AccountSessionResponse, ConnectPaymentsBody, PaymentsReadinessView } from "@maple/contracts";
import { connectPayments, createPaymentsSession, getPaymentsReadiness, type MerchantActor } from "@maple/core";
import type { Context } from "hono";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
type Ctx = Context<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["merchant-payments"];
const readiness = { 200: { description: "Card payments readiness", ...json(PaymentsReadinessView) } };

export function merchantPaymentRoutes(app: App, services: ApiServices): void {
  const deps = services.commerce;
  const actor = (c: Ctx): MerchantActor => c.get("merchant").actor;

  app.openapi(createRoute({ method: "get", path: "/v1/merchant/payments", tags, request: { query: z.object({ store_id: z.uuid() }) }, responses: readiness }),
  async (c) => c.json(await getPaymentsReadiness(deps, actor(c), c.req.valid("query").store_id), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/merchant/payments/connect", tags, request: { body: json(ConnectPaymentsBody) }, responses: readiness }),
  async (c) => {
    idempotencyKey(c);
    return c.json(await connectPayments(deps, actor(c), c.req.valid("json").store_id, c.get("session")?.recentAuthAt ?? null), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/merchant/payments/account-session", tags, request: { body: json(AccountSessionBody) },
    responses: { 200: { description: "Short-lived client secret for Connect embedded components", ...json(AccountSessionResponse) } } }),
  async (c) => {
    const body = c.req.valid("json");
    c.header("Cache-Control", "no-store");
    return c.json(await createPaymentsSession(deps, actor(c), body.store_id, body.components, c.get("session")?.recentAuthAt ?? null), 200);
  });
}
