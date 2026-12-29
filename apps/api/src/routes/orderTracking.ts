// Customer order tracking for the web (07 UX-007, W3.4) and "Get help" with an order (UX-009). The page reads the capability from `/o/{id}#t=` and sends
// it in the `X-Tracking-Token` header — never in a URL, so it stays out of logs, Referer and history. Cancel also
// needs an allowed Origin (the custom header already forces a CORS preflight; this is belt and braces).
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, CancelOrderOutput, NoCourierChoice, OrderIssueBody, OrderIssueResult, OrderRating, OrderRatingView, OrderReceipt, OrderSupportReply, OrderSupportThread, RateOrderBody, TrackedOrderStatus } from "@maple/contracts";
import { cancelTrackedOrder, chooseWithoutCourier, getOrderSupport, orderReceipt, rateTrackedOrder, readTrackedRating, replyToSupport, reportTrackedIssue, trackOrder, type TrackingProof } from "@maple/core";
import type { Context } from "hono";
import { customerId, type ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["orders"];
const params = z.object({ id: z.uuid() });
export const TRACKING_HEADER = "X-Tracking-Token";
const CancelBody = z.strictObject({ reason: z.enum(["CHANGED_MIND", "ORDERED_BY_MISTAKE", "TOO_SLOW", "OTHER"]) });
const CancelResult = CancelOrderOutput.pick({ result: true, stage: true });

/** The link's token, or the signed-in person (their own orders only). A shared counter tablet is nobody's account. */
export function trackingProof(c: Context<{ Variables: ApiVariables }>): TrackingProof {
  return { token: c.req.header(TRACKING_HEADER), sessionUserId: customerId(c) };
}

export function orderTrackingRoutes(app: App, services: ApiServices, origins: readonly string[]): void {
  const deps = services.commerce;
  app.use("/v1/orders/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
  });

  app.openapi(createRoute({ method: "get", path: "/v1/orders/{id}/track", tags, request: { params },
    responses: { 200: { description: "Order status for its tracking link", ...json(TrackedOrderStatus) } } }),
  async (c) => {
    const { id } = c.req.valid("param");
    return c.json(await trackOrder(deps, id, trackingProof(c)), 200);
  });

  app.openapi(createRoute({ method: "get", path: "/v1/orders/{id}/receipt", tags, request: { params },
    responses: { 200: { description: "Receipt: what was charged, by which restaurant", ...json(OrderReceipt) } } }),
  async (c) => c.json(await orderReceipt(deps, c.req.valid("param").id, trackingProof(c)), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/orders/{id}/track/cancel", tags,
    request: { params, body: json(CancelBody) },
    responses: { 200: { description: "Cancel result (before acceptance: canceled, not charged)", ...json(CancelResult) } } }),
  async (c) => {
    if (!origins.includes(c.req.header("origin") ?? "")) throw new AppError("CSRF_FAILED", "Refresh the page and try again.");
    const { id } = c.req.valid("param");
    const { reason } = c.req.valid("json");
    return c.json(await cancelTrackedOrder(deps, id, trackingProof(c), reason), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/orders/{id}/track/issue", tags, request: { params, body: json(OrderIssueBody) },
    responses: { 201: { description: "Problem reported to our support team", ...json(OrderIssueResult) } } }),
  async (c) => {
    if (!origins.includes(c.req.header("origin") ?? "")) throw new AppError("CSRF_FAILED", "Refresh the page and try again.");
    const r = await reportTrackedIssue(deps, c.req.valid("param").id, trackingProof(c), c.req.valid("json"));
    return c.json({ case_id: r.caseId, reference: r.caseId.slice(-8), priority: r.priority }, 201);
  });
  noCourierRoute(app, services, origins);
  ratingRoutes(app, services, origins);
  supportThreadRoutes(app, services, origins);
}

/** 07 §15: stars for a finished order, by whoever holds its link or placed it. */
function ratingRoutes(app: App, services: ApiServices, origins: readonly string[]): void {
  const deps = services.commerce;
  const path = "/v1/orders/{id}/track/rating";
  app.openapi(createRoute({ method: "get", path, tags, request: { params }, responses: { 200: { description: "Null while the order can't be rated", ...json(OrderRatingView) } } }),
    async (c) => c.json({ rating: await readTrackedRating(deps, c.req.valid("param").id, trackingProof(c)) }, 200));
  app.openapi(createRoute({ method: "post", path, tags, request: { params, body: json(RateOrderBody) }, responses: { 200: { description: "As it stands now", ...json(OrderRating) } } }),
    async (c) => {
      if (!origins.includes(c.req.header("origin") ?? "")) throw new AppError("CSRF_FAILED", "Refresh the page and try again.");
      return c.json(await rateTrackedOrder(deps, c.req.valid("param").id, trackingProof(c), c.req.valid("json")), 200);
    });
}

/** 05 §6.1: collect it instead, or cancel for a full refund. The answer is the order as it is now. */
function noCourierRoute(app: App, services: ApiServices, origins: readonly string[]): void {
  const deps = services.commerce;
  app.openapi(createRoute({ method: "post", path: "/v1/orders/{id}/track/no-courier", tags,
    request: { params, body: json(z.strictObject({ choice: NoCourierChoice })) },
    responses: { 200: { description: "Choice recorded; the order changes within seconds", ...json(TrackedOrderStatus) } } }),
  async (c) => {
    if (!origins.includes(c.req.header("origin") ?? "")) throw new AppError("CSRF_FAILED", "Refresh the page and try again.");
    const { id } = c.req.valid("param");
    await chooseWithoutCourier(deps, id, trackingProof(c), c.req.valid("json").choice);
    return c.json(await trackOrder(deps, id, trackingProof(c)), 200);
  });
}

/** 09 §5: our answers to what they reported, and their reply. */
function supportThreadRoutes(app: App, services: ApiServices, origins: readonly string[]): void {
  const deps = services.commerce;
  app.openapi(createRoute({ method: "get", path: "/v1/orders/{id}/track/support", tags, request: { params },
    responses: { 200: { description: "Problems reported on this order and the conversation about each", ...json(OrderSupportThread) } } }),
  async (c) => c.json(await getOrderSupport(deps, c.req.valid("param").id, trackingProof(c)), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/orders/{id}/track/support", tags, request: { params, body: json(OrderSupportReply) },
    responses: { 200: { description: "The conversation with the reply in it", ...json(OrderSupportThread) } } }),
  async (c) => {
    if (!origins.includes(c.req.header("origin") ?? "")) throw new AppError("CSRF_FAILED", "Refresh the page and try again.");
    return c.json(await replyToSupport(deps, c.req.valid("param").id, trackingProof(c), c.req.valid("json")), 200);
  });
}
