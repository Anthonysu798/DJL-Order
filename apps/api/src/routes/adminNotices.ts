// The console's bell (09 §17): the caller's own inbox and their read marks. Any staff role; each sees what is addressed
// to them or to their role. An id that is not theirs answers 404, like one that does not exist. Marking read is not on
// the audit log (it changes one person's bell and nothing else), and its answer is not kept under an Idempotency-Key
// (http/adminWriteOnce.ts): marking twice is marking once.
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { StaffNoticePage, StaffNoticeQuery, StaffNoticeRead, StaffNoticesMarked } from "@maple/contracts";
import { listStaffNotices, markStaffNoticesRead, type AdminDeps } from "@maple/core";
import type { ActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];

export function adminNoticeRoutes(app: App, deps: Pick<AdminDeps, "pool" | "clock">, actorOf: ActorOf): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/notices", tags, request: { query: StaffNoticeQuery },
    responses: { 200: { description: "The caller's notices, newest first, 30 at a time, with how many are unread", ...json(StaffNoticePage) } } }),
  async (c) => c.json(await listStaffNotices(deps, await actorOf(c), c.req.valid("query")), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/admin/notices/read", tags, request: { body: json(StaffNoticeRead) },
    responses: { 200: { description: "Marked read for the caller alone. An id that is not the caller's → 404, and nothing is marked", ...json(StaffNoticesMarked) } } }),
  async (c) => c.json(await markStaffNoticesRead(deps, await actorOf(c), c.req.valid("json")), 200));
}
