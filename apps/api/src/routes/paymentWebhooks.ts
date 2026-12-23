// Stripe webhooks (specs/04 §5; Stripe docs: webhooks/signature, event destinations). Two destinations, two secrets:
// snapshot events from connected accounts at /v1/webhooks/stripe, thin v2 account events at /v1/webhooks/stripe-v2.
// The signature is verified on the exact raw body (±300 s), the event is deduped by id and queued, and we answer 200
// fast; the worker re-retrieves the object before acting. With PAYMENTS_ADAPTER=mock the same routes take mock-signed
// events, and /v1/dev/mock-payments/confirm plays the customer and Stripe for the test-card panel (never in production).
import { AppError, MockPaymentAction } from "@maple/contracts";
import { asProviderError, recordPaymentWebhook } from "@maple/core";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
type Ctx = Context<{ Variables: ApiVariables }>;

function signatureRejected(c: Ctx, error: unknown): Response {
  if (!asProviderError(error)) throw error;
  c.get("log")?.warn("webhook.signature_rejected", { route: c.req.path });
  return c.json({ received: false }, 400);
}

export function paymentWebhookRoutes(app: App, services: ApiServices): void {
  const { payments, pool, clock } = services.commerce;

  app.post("/v1/webhooks/stripe", async (c) => {
    const raw = await c.req.text();
    let event;
    try {
      event = payments.verifyWebhook(raw, c.req.header("stripe-signature") ?? "");
    } catch (error) {
      return signatureRejected(c, error);
    }
    const fresh = await recordPaymentWebhook(pool, {
      provider: "stripe", eventId: event.id, type: event.type, account: event.account, objectId: event.objectId, livemode: event.livemode, rawBody: raw,
    }, clock.now());
    c.get("log")?.info("webhook.received", { event_type: event.type, duplicate: !fresh });
    return c.json({ received: true }, 200);
  });

  app.post("/v1/webhooks/stripe-v2", async (c) => {
    const raw = await c.req.text();
    let event;
    try {
      event = payments.verifyThinEvent(raw, c.req.header("stripe-signature") ?? "");
    } catch (error) {
      return signatureRejected(c, error);
    }
    await recordPaymentWebhook(pool, {
      provider: "stripe_v2", eventId: event.id, type: event.type, account: null, objectId: event.relatedObjectId, livemode: event.livemode, rawBody: raw,
    }, clock.now());
    return c.json({ received: true }, 200);
  });
}

/** Dev only: the test-card panel. Mounted only with the mock adapter outside production (see app.ts). */
export function devMockPaymentRoutes(app: App, services: ApiServices): void {
  const driver = services.testCard;
  if (!driver) return;
  app.post("/v1/dev/mock-payments/confirm", async (c) => {
    const parsed = MockPaymentAction.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) throw new AppError("VALIDATION_FAILED", "Expected { client_secret, outcome }");
    let signed;
    try {
      signed = driver.confirmTestCard(parsed.data.client_secret, parsed.data.outcome);
    } catch (error) {
      if (asProviderError(error)) throw new AppError("NOT_FOUND", "No such payment session");
      throw error;
    }
    const { payments, pool } = services.commerce;
    for (const s of signed) {
      const event = payments.verifyWebhook(s.rawBody, s.signatureHeader); // the same verification as the real route
      await recordPaymentWebhook(pool, {
        provider: "stripe", eventId: event.id, type: event.type, account: event.account, objectId: event.objectId, livemode: false, rawBody: s.rawBody,
      }, services.clock.now());
    }
    return c.json({ ok: true }, 200);
  });
}
