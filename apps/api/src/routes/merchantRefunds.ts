// A restaurant's refunds and "can't make it" (specs/08 §4.4, §9, §10). MANAGER+; limits, recent sign-in and tenancy are
// enforced in core. A repeated tap is refused by expected_version, so one decision never pays twice.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { BoardOrder, CannotFulfilBody, IssueRefundBody, OrderRefunds, RefundPreview, RefundPreviewBody } from "@maple/contracts";
import { cannotFulfil, getMerchantRefunds, issueMerchantRefund, previewMerchantRefund } from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const params = z.object({ id: z.uuid() });
const tags = ["merchant-orders"];
const path = "/v1/merchant/orders/{id}";

export function merchantRefundRoutes(app: App, services: ApiServices): void {
  app.openapi(createRoute({ method: "get", path: `${path}/refunds`, tags, request: { params }, responses: { 200: { description: "What can be refunded, and what was", ...json(OrderRefunds) } } }),
    async (c) => c.json(await getMerchantRefunds(services, c.get("merchant").actor, c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "post", path: `${path}/refunds/preview`, tags, request: { params, body: json(RefundPreviewBody.pick({ want: true })) },
    responses: { 200: { description: "The exact amount, nothing sent", ...json(RefundPreview) } } }),
  async (c) => c.json(await previewMerchantRefund(services, c.get("merchant").actor, c.req.valid("param").id, c.req.valid("json").want), 200));

  app.openapi(createRoute({ method: "post", path: `${path}/refunds`, tags, request: { params, body: json(IssueRefundBody) }, responses: { 200: { description: "Refunds after this one", ...json(OrderRefunds) } } }),
    async (c) => {
      idempotencyKey(c);
      const b = c.req.valid("json");
      return c.json(await issueMerchantRefund(services, c.get("merchant").actor, {
        orderId: c.req.valid("param").id, expectedVersion: b.expected_version, want: b.want, reason: b.reason, recentAuthAt: c.get("session")?.recentAuthAt ?? null,
      }), 200);
    });

  app.openapi(createRoute({ method: "post", path: `${path}/cannot-fulfil`, tags, request: { params, body: json(CannotFulfilBody) }, responses: { 200: { description: "Order, being canceled", ...json(BoardOrder) } } }),
    async (c) => {
      idempotencyKey(c);
      const b = c.req.valid("json");
      return c.json(await cannotFulfil(services, c.get("merchant").actor, {
        orderId: c.req.valid("param").id, expectedVersion: b.expected_version, reason: b.reason, recentAuthAt: c.get("session")?.recentAuthAt ?? null,
      }), 200);
    });
}
