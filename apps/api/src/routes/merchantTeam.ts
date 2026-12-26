// Merchant team (specs/08 §2, §7 Team, §10 /v1/merchant/stores/{id}/members). Roles and tenancy are enforced in
// core + RLS; another merchant's store, member or invite is 404. Registered after merchantStoreRoutes, whose
// /v1/merchant/* middleware supplies the caller's memberships.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { ChangeRoleRequest, InviteRequest, InviteResponse, TeamMember, TeamResponse } from "@maple/contracts";
import { changeMemberRole, inviteMember, listTeam, removeMember, revokeInvite } from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const StoreParam = z.object({ id: z.uuid() });
const MemberParam = z.object({ id: z.uuid(), user_id: z.uuid() });
const InviteParam = z.object({ id: z.uuid(), invite_id: z.uuid() });
const base = "/v1/merchant/stores/{id}";
const tags = ["merchant-team"];

export function merchantTeamRoutes(app: App, services: ApiServices): void {
  const actor = (c: { get(k: "merchant"): ApiVariables["merchant"] }) => c.get("merchant").actor;
  const recent = (c: { get(k: "session"): ApiVariables["session"] }) => c.get("session")?.recentAuthAt ?? null;

  app.openapi(createRoute({ method: "get", path: `${base}/members`, tags, request: { params: StoreParam },
    responses: { 200: { description: "Members and open invites (MANAGER+)", ...json(TeamResponse) } } }),
  async (c) => c.json(await listTeam(services, actor(c), c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "post", path: `${base}/members`, tags, request: { params: StoreParam, body: json(InviteRequest) },
    responses: { 201: { description: "Invite created (same answer whether or not the address has an account)", ...json(InviteResponse) } } }),
  async (c) => c.json(await inviteMember(services, actor(c), c.req.valid("param").id, c.req.valid("json"), recent(c)), 201));

  app.openapi(createRoute({ method: "patch", path: `${base}/members/{user_id}`, tags, request: { params: MemberParam, body: json(ChangeRoleRequest) },
    responses: { 200: { description: "Role changed (OWNER)", ...json(TeamMember) } } }),
  async (c) => {
    const p = c.req.valid("param");
    return c.json(await changeMemberRole(services, actor(c), p.id, p.user_id, c.req.valid("json"), recent(c)), 200);
  });

  app.openapi(createRoute({ method: "delete", path: `${base}/members/{user_id}`, tags, request: { params: MemberParam },
    responses: { 200: { description: "Member removed (OWNER; never the last owner)", ...json(z.object({ removed: z.literal(true) })) } } }),
  async (c) => {
    const p = c.req.valid("param");
    return c.json(await removeMember(services, actor(c), p.id, p.user_id, recent(c)), 200);
  });

  app.openapi(createRoute({ method: "delete", path: `${base}/invites/{invite_id}`, tags, request: { params: InviteParam },
    responses: { 200: { description: "Invite withdrawn", ...json(z.object({ revoked: z.literal(true) })) } } }),
  async (c) => {
    const p = c.req.valid("param");
    return c.json(await revokeInvite(services, actor(c), p.id, p.invite_id), 200);
  });
}
