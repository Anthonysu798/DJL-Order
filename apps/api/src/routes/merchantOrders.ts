// Order board API (specs/08 §10). STAFF+ unless noted; every write carries expected_version (stale → 409
// ORDER_CHANGED with the current order). Tenancy and roles are enforced in core + RLS; strangers get 404.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  AcceptOrderBody, AcceptWithChangesBody, AdjustPrepBody, BoardOrder, BoardQuery, BoardResponse, CancelRequestAnswerBody, ChangesPreview,
  HandoverOverrideBody, RejectOrderBody, StatusStepBody, StoreOrderMessages, VerifyPickupBody, VerifyPickupResponse,
} from "@maple/contracts";
import {
  acceptOrder, acceptWithChanges, adjustPrep, answerCancelRequest, getBoard, handoverOverride, markPreparing, markReady, previewChanges,
  readStoreMessages, rejectOrder, verifyPickup,
} from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { idempotencyKey } from "./carts.ts";
import { merchantCourierRoutes } from "./merchantCouriers.ts";
import { merchantDriverRoutes } from "./merchantDrivers.ts";
import { merchantRefundRoutes } from "./merchantRefunds.ts";
import { storeEventsRoute } from "./storeEvents.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const OrderParam = z.object({ id: z.uuid() });
const ok = { 200: { description: "Order", ...json(BoardOrder) } };
const post = <B extends z.ZodType>(path: string, body: B) =>
  createRoute({ method: "post", path: `/v1/merchant/orders/{id}/${path}`, tags: ["merchant-orders"], request: { params: OrderParam, body: json(body) }, responses: ok });

const removalsOf = (body: { removals: { order_item_id: string; quantity: number }[] }) =>
  body.removals.map((r) => ({ orderItemId: r.order_item_id, quantity: r.quantity }));

export function merchantOrderRoutes(app: App, services: ApiServices): void {
  // requireMerchant is mounted on /v1/merchant/* by merchantStoreRoutes.
  app.openapi(createRoute({ method: "get", path: "/v1/merchant/orders", tags: ["merchant-orders"], request: { query: BoardQuery }, responses: { 200: { description: "Board", ...json(BoardResponse) } } }),
    async (c) => {
      const q = c.req.valid("query");
      return c.json(await getBoard(services, c.get("merchant").actor, { storeId: q.store_id ?? null, view: q.view }), 200);
    });

  app.openapi(createRoute({ method: "get", path: "/v1/merchant/orders/{id}/messages", tags: ["merchant-orders"], request: { params: OrderParam }, responses: { 200: { description: "Messages from DJL Order support about this order", ...json(StoreOrderMessages) } } }),
    async (c) => c.json(await readStoreMessages(services, c.get("merchant").actor, c.req.valid("param").id), 200));

  app.openapi(post("accept", AcceptOrderBody), async (c) => {
    const b = c.req.valid("json");
    return c.json(await acceptOrder(services, c.get("merchant").actor, { orderId: c.req.valid("param").id, expectedVersion: b.expected_version, idempotencyKey: idempotencyKey(c), prepMinutes: b.prep_minutes }), 200);
  });

  app.openapi(createRoute({
    method: "post", path: "/v1/merchant/orders/{id}/changes-preview", tags: ["merchant-orders"],
    request: { params: OrderParam, body: json(AcceptWithChangesBody.pick({ removals: true })) }, responses: { 200: { description: "Preview", ...json(ChangesPreview) } },
  }), async (c) => c.json(await previewChanges(services, c.get("merchant").actor, c.req.valid("param").id, removalsOf(c.req.valid("json"))), 200));

  app.openapi(post("accept-with-changes", AcceptWithChangesBody), async (c) => {
    const b = c.req.valid("json");
    return c.json(await acceptWithChanges(services, c.get("merchant").actor, {
      orderId: c.req.valid("param").id, expectedVersion: b.expected_version, idempotencyKey: idempotencyKey(c), prepMinutes: b.prep_minutes, removals: removalsOf(b),
    }), 200);
  });

  app.openapi(post("reject", RejectOrderBody), async (c) => {
    const b = c.req.valid("json");
    return c.json(await rejectOrder(services, c.get("merchant").actor, {
      orderId: c.req.valid("param").id, expectedVersion: b.expected_version, idempotencyKey: idempotencyKey(c), reason: b.reason, ...(b.detail ? { detail: b.detail } : {}),
    }), 200);
  });

  app.openapi(post("preparing", StatusStepBody), async (c) =>
    c.json(await markPreparing(services, c.get("merchant").actor, { orderId: c.req.valid("param").id, expectedVersion: c.req.valid("json").expected_version, idempotencyKey: idempotencyKey(c) }), 200));

  app.openapi(post("ready", StatusStepBody), async (c) =>
    c.json(await markReady(services, c.get("merchant").actor, { orderId: c.req.valid("param").id, expectedVersion: c.req.valid("json").expected_version, idempotencyKey: idempotencyKey(c) }), 200));

  app.openapi(post("adjust-prep", AdjustPrepBody), async (c) => {
    const b = c.req.valid("json");
    return c.json(await adjustPrep(services, c.get("merchant").actor, { orderId: c.req.valid("param").id, expectedVersion: b.expected_version, idempotencyKey: idempotencyKey(c), addMinutes: b.add_minutes }), 200);
  });

  app.openapi(createRoute({
    method: "post", path: "/v1/merchant/orders/{id}/verify-pickup", tags: ["merchant-orders"],
    request: { params: OrderParam, body: json(VerifyPickupBody) }, responses: { 200: { description: "Result", ...json(VerifyPickupResponse) } },
  }), async (c) => {
    const r = await verifyPickup(services, c.get("merchant").actor, c.req.valid("param").id, c.req.valid("json").code);
    if (r.result === "WRONG_CODE") return c.json({ result: r.result, attempts_left: r.attemptsLeft }, 200);
    if (r.result === "LOCKED") return c.json({ result: r.result, locked_until: r.lockedUntil }, 200);
    return c.json({ result: r.result }, 200);
  });

  app.openapi(post("handover-override", HandoverOverrideBody), async (c) => { // MANAGER+ (enforced in core)
    const b = c.req.valid("json");
    return c.json(await handoverOverride(services, c.get("merchant").actor, { orderId: c.req.valid("param").id, expectedVersion: b.expected_version, reason: b.reason }), 200);
  });

  app.openapi(post("cancel-request", CancelRequestAnswerBody), async (c) => {
    const b = c.req.valid("json");
    return c.json(await answerCancelRequest(services, c.get("merchant").actor, { orderId: c.req.valid("param").id, expectedVersion: b.expected_version, approve: b.approve, recentAuthAt: c.get("session")?.recentAuthAt ?? null }), 200);
  });

  merchantRefundRoutes(app, services);
  merchantDriverRoutes(app, services);
  merchantCourierRoutes(app, services);
  storeEventsRoute(app, services);
}
