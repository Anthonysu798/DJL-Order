// Staff sign-in in the console (09 §1): a person's own passkeys, the staff list, the reset by another ADMIN, and who is
// staff at all: giving a role, changing it, taking it away (ADMIN, second step ≤ 5 min old, audited, every ADMIN told).
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { PasskeyList, StaffGrantBody, StaffList, StaffResetBody, StaffRevokeBody, StaffRoleBody } from "@maple/contracts";
import { changeStaffRole, grantStaffRole, listStaff, listStaffPasskeys, removeStaffPasskey, resetStaffSignIn, revokeStaffRole, type StaffGrantDeps } from "@maple/core";
import type { ActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const params = z.object({ id: z.uuid() });
const tags = ["admin"];

export function staffAccessRoutes(app: App, deps: StaffGrantDeps, actorOf: ActorOf): void {
  const mine = { 200: { description: "This person's staff passkeys", ...json(PasskeyList) } };
  app.openapi(createRoute({ method: "get", path: "/v1/admin/passkeys", tags, responses: mine }),
    async (c) => c.json({ passkeys: await listStaffPasskeys(deps, await actorOf(c)) }, 200));
  app.openapi(createRoute({ method: "delete", path: "/v1/admin/passkeys/{id}", tags, request: { params }, responses: mine }),
    async (c) => c.json({ passkeys: await removeStaffPasskey(deps, await actorOf(c), c.req.valid("param").id) }, 200));

  const staff = { 200: { description: "Everyone with a staff role (ADMIN only)", ...json(StaffList) } };
  app.openapi(createRoute({ method: "get", path: "/v1/admin/staff", tags, responses: staff }),
    async (c) => c.json({ staff: await listStaff(deps, await actorOf(c)) }, 200));
  app.openapi(createRoute({ method: "post", path: "/v1/admin/staff/{id}/reset", tags, request: { params, body: json(StaffResetBody) }, responses: staff }),
    async (c) => {
      idempotencyKey(c);
      return c.json({ staff: await resetStaffSignIn(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json").reason) }, 200);
    });
  staffRoleRoutes(app, deps, actorOf);
}

function staffRoleRoutes(app: App, deps: StaffGrantDeps, actorOf: ActorOf): void {
  const staff = { 200: { description: "Everyone with a staff role, after the change (ADMIN only)", ...json(StaffList) } };
  app.openapi(createRoute({ method: "post", path: "/v1/admin/staff", tags, request: { body: json(StaffGrantBody) }, responses: staff }),
    async (c) => {
      idempotencyKey(c);
      return c.json({ staff: await grantStaffRole(deps, await actorOf(c), c.req.valid("json")) }, 200);
    });
  app.openapi(createRoute({ method: "put", path: "/v1/admin/staff/{id}/role", tags, request: { params, body: json(StaffRoleBody) }, responses: staff }),
    async (c) => {
      idempotencyKey(c);
      const body = c.req.valid("json");
      return c.json({ staff: await changeStaffRole(deps, await actorOf(c), c.req.valid("param").id, body.role, body.reason) }, 200);
    });
  app.openapi(createRoute({ method: "post", path: "/v1/admin/staff/{id}/revoke", tags, request: { params, body: json(StaffRevokeBody) }, responses: staff }),
    async (c) => {
      idempotencyKey(c);
      return c.json({ staff: await revokeStaffRole(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json").reason) }, 200);
    });
}
