// DoorDash Drive webhooks are not signed. DoorDash sends back, word for word, the Authorization header value typed into
// its portal ("Basic Auth"), so `secret` is that whole value: make it long and random, one per environment. The header
// proves the sender but not the body, so the event is only a reason to read the delivery again (05 §4.6). DoorDash's
// other option, OAuth against a token endpoint of ours, is not built.
// Docs: https://developer.doordash.com/en-US/docs/drive/how_to/webhooks · https://developer.doordash.com/en-US/docs/drive/reference/webhooks
import { createHash } from "node:crypto";
import { z } from "zod";
import { optional, timeSchema } from "../courierFacts.ts";
import { header, readBody, refuse, sameSecret, tooOld } from "../courierWebhook.ts";
import type { CourierStatus, VerifyCourierWebhook } from "../types.ts";

const EVENTS: Readonly<Record<string, CourierStatus>> = {
  DASHER_CONFIRMED: "ASSIGNED", DASHER_CONFIRMED_PICKUP_ARRIVAL: "AT_PICKUP", DASHER_PICKED_UP: "PICKED_UP", DASHER_CONFIRMED_DROPOFF_ARRIVAL: "AT_DROPOFF",
  DASHER_DROPPED_OFF: "DELIVERED", DELIVERY_CANCELLED: "CANCELED",
  // On the way back the courier still has the food (05 §4.5).
  DELIVERY_RETURN_INITIALIZED: "PICKED_UP", DASHER_CONFIRMED_RETURN_ARRIVAL: "PICKED_UP", DELIVERY_RETURNED: "RETURNED",
};

const eventSchema = z.object({
  event_name: z.string().min(1).max(100),
  external_delivery_id: z.string().min(1).max(200),
  created_at: timeSchema,
  pickup_external_business_id: optional(z.string().max(100)),
});

export const verifyDoorDashDriveWebhook: VerifyCourierWebhook = (rawBody, headers, secret, now) => {
  const given = header(headers, "authorization");
  if (!secret || !given || !sameSecret(given, secret)) return refuse("SIGNATURE");
  const parsed = eventSchema.safeParse(readBody(rawBody));
  if (!parsed.success) return refuse("MALFORMED");
  const e = parsed.data;
  if (tooOld(e.created_at, now)) return refuse("STALE");
  const status = Object.hasOwn(EVENTS, e.event_name) ? EVENTS[e.event_name] : undefined;
  if (!status) return refuse("IGNORED"); // positions, batches, events we do not know
  // No event id is sent: the same event of the same delivery made at the same moment is one event.
  const key = createHash("sha256").update(JSON.stringify([e.external_delivery_id, e.event_name, e.created_at])).digest("hex").slice(0, 32);
  return {
    ok: true,
    event: {
      provider: "DOORDASH_DRIVE", eventId: `dd_${key}`, externalId: e.external_delivery_id, providerDeliveryId: null,
      externalCustomerId: e.pickup_external_business_id, livemode: null, status, occurredAt: e.created_at,
    },
  };
};
