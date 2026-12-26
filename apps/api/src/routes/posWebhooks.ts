// Square's events (specs/02 §10.7). The signature covers our registered address and the exact bytes, so the raw body is
// checked before anything is parsed; older than 5 minutes is refused. We keep ids and answer fast; the worker asks Square.
// Docs: https://developer.squareup.com/docs/webhooks/step3validate · https://developer.squareup.com/docs/webhooks/overview (10 s to answer)
import { recordPosWebhook } from "@maple/core";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { deliverectWebhookRoutes, isPosError } from "./deliverectWebhooks.ts";

const objectId = (data: unknown): string | null => {
  const id = typeof data === "object" && data !== null ? (data as { id?: unknown }).id : null;
  return typeof id === "string" ? id.slice(0, 200) : null;
};

export function posWebhookRoutes(app: OpenAPIHono<{ Variables: ApiVariables }>, services: ApiServices, trustedIpHeader: string | null): void {
  const { pos } = services;
  if (!pos) return;
  const { square, deliverect, livemode } = pos;
  if (deliverect) deliverectWebhookRoutes(app, deliverect, { clock: services.clock, livemode, trustedIpHeader });
  if (!square) return;
  app.post("/v1/webhooks/square", async (c) => {
    const raw = new Uint8Array(await c.req.arrayBuffer());
    let event;
    try { event = square.adapter.verifyWebhook(raw, c.req.raw.headers); } catch (error) {
      if (!isPosError(error)) throw error;
      c.get("log")?.warn("webhook.signature_rejected", { route: c.req.path });
      return c.json({ received: false }, 400);
    }
    const fresh = await recordPosWebhook(services.pool, {
      provider: "square", eventId: event.eventId.slice(0, 200), type: event.type.slice(0, 100), account: event.merchantId?.slice(0, 200) ?? null, objectId: objectId(event.data), livemode, rawBody: raw,
    }, services.clock.now());
    c.get("log")?.info("webhook.received", { event_type: event.type, duplicate: !fresh });
    return c.json({ received: true }, 200);
  });
}
