// Waitlist (EC-003) and whether restaurants can sign up now (09 §3). Joining and
// leaving always answer 204: they never say who is on it.
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { SignUpOpen, SignUpQuery, WaitlistInvite, WaitlistJoin, WaitlistLeave, WaitlistPlaces } from "@maple/contracts";
import { inviteWaitlist, joinWaitlist, leaveWaitlist, listWaitlist, restaurantSignUpOpen, type AdminDeps } from "@maple/core";
import type { Context } from "hono";
import type { ActorOf } from "../http/adminActor.ts";
import { visitorOf } from "../http/clientIp.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });

export function waitlistRoutes(app: App, services: ApiServices, trustedIpHeader: string | null): void {
  const ipOf = (c: Context) => visitorOf(c, trustedIpHeader);
  app.openapi(createRoute({ method: "post", path: "/v1/waitlist", tags: ["waitlist"], request: { body: json(WaitlistJoin) }, responses: { 204: { description: "On the list" } } }),
    async (c) => { await joinWaitlist(services, c.req.valid("json"), ipOf(c)); return c.body(null, 204); });
  app.openapi(createRoute({ method: "post", path: "/v1/waitlist/leave", tags: ["waitlist"], request: { body: json(WaitlistLeave) }, responses: { 204: { description: "Not on the list any more" } } }),
    async (c) => { await leaveWaitlist(services, c.req.valid("json"), ipOf(c)); return c.body(null, 204); });
  app.openapi(createRoute({ method: "get", path: "/v1/restaurant-sign-up", tags: ["waitlist"], request: { query: SignUpQuery },
    responses: { 200: { description: "Whether new restaurants can sign up, and go live in a place", ...json(SignUpOpen) } } }),
  async (c) => {
    const { province, city } = c.req.valid("query");
    return c.json(await restaurantSignUpOpen(services.pool, province && city ? { province, city } : undefined), 200);
  });
}

export function adminWaitlistRoutes(app: App, deps: AdminDeps, actorOf: ActorOf): void {
  const list = { 200: { description: "Who is waiting, by city", ...json(WaitlistPlaces) } };
  app.openapi(createRoute({ method: "get", path: "/v1/admin/waitlist", tags: ["admin"], responses: list }),
    async (c) => c.json({ places: await listWaitlist(deps, await actorOf(c)) }, 200));
  app.openapi(createRoute({ method: "post", path: "/v1/admin/waitlist/invite", tags: ["admin"], request: { body: json(WaitlistInvite) }, responses: list }),
    async (c) => { idempotencyKey(c); return c.json({ places: await inviteWaitlist(deps, await actorOf(c), c.req.valid("json")) }, 200); });
}
