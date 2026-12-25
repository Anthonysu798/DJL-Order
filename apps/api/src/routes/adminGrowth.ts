// Credits in the staff console (M11 §4.4, 09 §6.1). Mounted by adminRoutes; writes need CSRF and an Idempotency-Key, and a
// repeat is refused by the version or balance it was made for.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AdminGrowth, AllowEarningBody, DecideProposalBody, DecideReferralBody, PrepareReferralBody, ReferralFunnel, ReferralFunnelQuery, SetGrowthTermsBody, StorePaidOutBody } from "@maple/contracts";
import { allowEarningAgain, decideProposal, decideReferral, getAdminGrowth, getReferralFunnel, prepareReferral, proposePaidOut, proposeTerms, type AdminDeps } from "@maple/core";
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
  // Counts and amounts only (09 §6.2): no person, no order, no id.
  app.openapi(createRoute({ method: "get", path: "/v1/admin/growth/funnel", tags, request: { query: ReferralFunnelQuery },
    responses: { 200: { description: "Invitations used in the last 7, 30 or 90 days, step by step", ...json(ReferralFunnel) } } }),
    async (c) => c.json(await getReferralFunnel(deps, await actorOf(c), c.req.valid("query")), 200));
  app.openapi(createRoute({ method: "put", path: "/v1/admin/growth/terms", tags, request: { body: json(SetGrowthTermsBody) }, responses: page("Asked; a second person starts it (FINANCE, ADMIN)") }),
    async (c) => { idempotencyKey(c); return c.json(await proposeTerms(deps, await actorOf(c), c.req.valid("json")), 200); });
  app.openapi(createRoute({ method: "post", path: "/v1/admin/growth/proposals/{id}", tags, request: { params: byId, body: json(DecideProposalBody) }, responses: page("Approved by a second person, or turned down") }),
    async (c) => { idempotencyKey(c); return c.json(await decideProposal(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200); });
  app.openapi(createRoute({ method: "post", path: "/v1/admin/growth/referrals/{id}/note", tags, request: { params: byId, body: json(PrepareReferralBody) }, responses: page("Prepared for the person who decides (SUPPORT)") }),
    async (c) => { idempotencyKey(c); return c.json(await prepareReferral(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200); });
  app.openapi(createRoute({ method: "post", path: "/v1/admin/growth/referrals/{id}", tags, request: { params: byId, body: json(DecideReferralBody) }, responses: page("After the decision (OPS, ADMIN)") }),
    async (c) => { idempotencyKey(c); return c.json(await decideReferral(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200); });
  app.openapi(createRoute({ method: "post", path: "/v1/admin/growth/stores/{id}/paid", tags, request: { params: byId, body: json(StorePaidOutBody) }, responses: page("Asked; a second person writes the e-Transfer down (FINANCE, ADMIN)") }),
    async (c) => { idempotencyKey(c); return c.json(await proposePaidOut(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200); });
  app.openapi(createRoute({ method: "post", path: "/v1/admin/growth/people/{id}/allow", tags, request: { params: byId, body: json(AllowEarningBody) }, responses: page("This person may earn again (OPS, ADMIN)") }),
    async (c) => { idempotencyKey(c); return c.json(await allowEarningAgain(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json").note), 200); });
}
