// Staff refunds and cancellations (specs/09 §5, §12; ADM-002, ADM-003). Role limits, the second person, recent sign-in
// and the audit entry are all in core. A refund over the caller's limit answers 200 with the refund waiting, not paid.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { DecideRefundBody, OrderRefunds, RefundPreview, RefundPreviewBody, StaffCancelBody, StaffRefundBody } from "@maple/contracts";
import { cancelOrderByStaff, decideStaffRefund, getStaffRefunds, issueStaffRefund, previewStaffRefund, type AdminDeps } from "@maple/core";
import type { adminActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const params = z.object({ id: z.uuid() });
const tags = ["admin"];
const path = "/v1/admin/orders/{id}";
const after = { 200: { description: "Refunds after the change", ...json(OrderRefunds) } };

export function adminRefundRoutes(app: App, deps: AdminDeps, actorOf: ReturnType<typeof adminActorOf>): void {
  app.openapi(createRoute({ method: "get", path: `${path}/refunds`, tags, request: { params }, responses: after }),
    async (c) => c.json(await getStaffRefunds(deps, await actorOf(c), c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "post", path: `${path}/refunds/preview`, tags, request: { params, body: json(RefundPreviewBody) },
    responses: { 200: { description: "The exact amount and who pays, nothing sent", ...json(RefundPreview) } } }),
  async (c) => {
    const b = c.req.valid("json");
    return c.json(await previewStaffRefund(deps, await actorOf(c), c.req.valid("param").id, b.want, b.fault ?? "RESTAURANT"), 200);
  });

  app.openapi(createRoute({ method: "post", path: `${path}/refunds`, tags, request: { params, body: json(StaffRefundBody) }, responses: after }), async (c) => {
    idempotencyKey(c);
    const b = c.req.valid("json");
    return c.json(await issueStaffRefund(deps, await actorOf(c), {
      orderId: c.req.valid("param").id, expectedVersion: b.expected_version, want: b.want, reason: b.reason, fault: b.fault, note: b.note,
    }), 200);
  });

  app.openapi(createRoute({ method: "post", path: `${path}/refunds/{refundId}/decision`, tags,
    request: { params: params.extend({ refundId: z.uuid() }), body: json(DecideRefundBody) }, responses: after }), async (c) => {
    idempotencyKey(c);
    const p = c.req.valid("param");
    const b = c.req.valid("json");
    return c.json(await decideStaffRefund(deps, await actorOf(c), { orderId: p.id, refundId: p.refundId, approve: b.approve, note: b.note }), 200);
  });

  app.openapi(createRoute({ method: "post", path: `${path}/cancel`, tags, request: { params, body: json(StaffCancelBody) }, responses: after }), async (c) => {
    idempotencyKey(c);
    const b = c.req.valid("json");
    return c.json(await cancelOrderByStaff(deps, await actorOf(c), { orderId: c.req.valid("param").id, expectedVersion: b.expected_version, note: b.note }), 200);
  });
}
