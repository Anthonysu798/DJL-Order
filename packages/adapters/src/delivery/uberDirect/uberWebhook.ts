// Uber Direct webhooks: HMAC-SHA256 of the raw body with the webhook's own signing key, hex, in x-uber-signature
// (x-postmates-signature also works for delivery events). Only event.delivery_status is used; it also fires when
// courier_imminent changes. event.courier_update (a position every 20 seconds) is ignored: no need to subscribe.
// Docs: https://developer.uber.com/docs/deliveries/guides/webhooks ·
// https://developer.uber.com/docs/deliveries/daas/references/api/webhooks/delivery-status-webhook
import { createHmac } from "node:crypto";
import { z } from "zod";
import { optional, timeSchema } from "../courierFacts.ts";
import { header, readBody, refuse, sameSecret, tooOld } from "../courierWebhook.ts";
import type { VerifyCourierWebhook } from "../types.ts";
import { UBER_DELIVERY_ID, uberStatus, uberStatusSchema } from "./uberDelivery.ts";

const kindSchema = z.object({ kind: z.string().max(100), created: optional(timeSchema), status: optional(z.string().max(50)), delivery_id: optional(z.string().max(200)) });
const eventSchema = z.object({
  id: z.string().min(1).max(200),
  created: timeSchema,
  status: uberStatusSchema,
  delivery_id: z.string().regex(UBER_DELIVERY_ID),
  customer_id: optional(z.string().max(200)),
  live_mode: z.boolean(),
  data: optional(z.object({ external_id: optional(z.string().max(300)), courier_imminent: optional(z.boolean()) })),
});

export const verifyUberDirectWebhook: VerifyCourierWebhook = (rawBody, headers, secret, now) => {
  const given = header(headers, "x-uber-signature") ?? header(headers, "x-postmates-signature");
  if (!secret || !given) return refuse("SIGNATURE");
  if (!sameSecret(createHmac("sha256", secret).update(rawBody).digest("hex"), given.trim().toLowerCase())) return refuse("SIGNATURE");
  const body = readBody(rawBody);
  const about = kindSchema.safeParse(body);
  if (!about.success) return refuse("MALFORMED");
  if (about.data.created && tooOld(about.data.created, now)) return refuse("STALE");
  if (about.data.kind !== "event.delivery_status") return refuse("IGNORED");
  // The way back to the restaurant (ret_…) also ends in "delivered": it must never look like the customer's delivery.
  if (about.data.delivery_id?.startsWith("ret_") || about.data.status === "shopping_completed") return refuse("IGNORED");
  const event = eventSchema.safeParse(body);
  if (!event.success) return refuse("MALFORMED");
  const e = event.data;
  return {
    ok: true,
    event: {
      provider: "UBER_DIRECT", eventId: e.id, externalId: e.data?.external_id || null, providerDeliveryId: e.delivery_id, externalCustomerId: e.customer_id,
      livemode: e.live_mode, status: uberStatus(e.status, e.data?.courier_imminent ?? null), occurredAt: e.created,
    },
  };
};
