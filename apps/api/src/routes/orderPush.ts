// Order updates in the browser (07 §7, §12): whether they are on offer, follow an order, stop following it. Same proof and
// same rules as the tracking page; a browser's push address travels in the body only, never in a URL.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, PushOffer, PushSubscribeBody, PushUnsubscribeBody } from "@maple/contracts";
import { followOrder, pushSwitchedOn, unfollowOrder } from "@maple/core";
import type { Context } from "hono";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { trackingProof } from "./orderTracking.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["orders"];
const params = z.object({ id: z.uuid() });

export function orderPushRoutes(app: App, services: ApiServices, origins: readonly string[]): void {
  const deps = services.commerce;
  const sameSite = (c: Context<{ Variables: ApiVariables }>) => {
    if (!origins.includes(c.req.header("origin") ?? "")) throw new AppError("CSRF_FAILED", "Refresh the page and try again.");
  };

  app.openapi(createRoute({ method: "get", path: "/v1/push", tags, responses: { 200: { description: "The key browsers need, or null while updates are not offered", ...json(PushOffer) } } }),
    async (c) => {
      const key = services.pushPublicKey;
      c.header("Cache-Control", "no-store"); // the switch works on the next page view
      return c.json({ public_key: key && (await pushSwitchedOn(deps.pool)) ? key : null }, 200);
    });

  app.openapi(createRoute({ method: "post", path: "/v1/orders/{id}/track/push", tags, request: { params, body: json(PushSubscribeBody) },
    responses: { 204: { description: "This browser gets the order's updates until it ends" } } }),
  async (c) => {
    sameSite(c);
    if (!services.pushPublicKey) throw new AppError("CHANNEL_PAUSED", "Order updates are switched off right now.");
    await followOrder(deps, c.req.valid("param").id, trackingProof(c), c.req.valid("json"));
    return c.body(null, 204);
  });

  app.openapi(createRoute({ method: "delete", path: "/v1/orders/{id}/track/push", tags, request: { params, body: json(PushUnsubscribeBody) },
    responses: { 204: { description: "Stopped, or was not on" } } }),
  async (c) => {
    sameSite(c);
    await unfollowOrder(deps, c.req.valid("param").id, trackingProof(c), c.req.valid("json").endpoint);
    return c.body(null, 204);
  });
}
