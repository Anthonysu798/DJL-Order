// Credits in the staff console (M11 §4.4, 09 §6.1). Mounted by adminRoutes; writes need CSRF and an Idempotency-Key, and a
// repeat is refused by the version or balance it was made for.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AdminGrowth, AllowEarningBody, DecideReferralBody, SetGrowthTermsBody, StorePaidOutBody } from "@maple/contracts";
import { allowEarningAgain, decideReferral, getAdminGrowth, recordStorePaidOut, setGrowthTerms, type AdminDeps } from "@maple/core";
import type { ActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];
const byId = z.object({ id: z.uuid() });
const page = (description: string) => ({ 200: { description, ...json(AdminGrowth) } });

export function adminGrowthRoutes(app: App, deps: AdminDeps, actorOf: ActorOf): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/growth", tags, responses: page("Offer, budget, invitations to check, balances") }),
    async (c) => c.json(await getAdminGrowth(deps, await actorOf(c)), 200));
  app.openapi(createRoute({ method: "put", path: "/v1/admin/growth/terms", tags, request: { body: json(SetGrowthTermsBody) }, responses: page("After the new offer (ADMIN)") }),
    async (c) => { idempotencyKey(c); return c.json(await setGrowthTerms(deps, await actorOf(c), c.req.valid("json")), 200); });
  app.openapi(createRoute({ method: "post", path: "/v1/admin/growth/referrals/{id}", tags, request: { params: byId, body: json(DecideReferralBody) }, responses: page("After the decision") }),
    async (c) => { idempotencyKey(c); return c.json(await decideReferral(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200); });
  app.openapi(createRoute({ method: "post", path: "/v1/admin/growth/stores/{id}/paid", tags, request: { params: byId, body: json(StorePaidOutBody) }, responses: page("After an e-Transfer was written down (FINANCE, ADMIN)") }),
    async (c) => c.json(await recordStorePaidOut(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json"), idempotencyKey(c)), 200));
  app.openapi(createRoute({ method: "post", path: "/v1/admin/growth/people/{id}/allow", tags, request: { params: byId, body: json(AllowEarningBody) }, responses: page("This person may earn again (OPS, ADMIN)") }),
    async (c) => { idempotencyKey(c); return c.json(await allowEarningAgain(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json").note), 200); });
}
