// What we read from DoorDash Drive's quote and delivery answers (one shape for both).
// Docs: https://developer.doordash.com/en-US/api/drive/ · https://developer.doordash.com/en-US/docs/drive/reference/delivery_statuses
import { z } from "zod";
import { centsSchema, cleanText, firstName, optional, snapshotOf, timeSchema, trackingLink } from "../courierFacts.ts";
import type { CourierStatus, DeliverySnapshot } from "../types.ts";

/** The documented states, plus `quote` (priced, no courier asked). The page lists none for the trip back to the store. */
const STATUS = {
  created: "REQUESTED", confirmed: "ASSIGNED", enroute_to_pickup: "ASSIGNED", arrived_at_pickup: "AT_PICKUP", picked_up: "PICKED_UP",
  enroute_to_dropoff: "PICKED_UP", arrived_at_dropoff: "AT_DROPOFF", delivered: "DELIVERED", cancelled: "CANCELED",
} as const satisfies Record<string, CourierStatus>;

export const doorDashQuoteSchema = z.object({
  external_delivery_id: z.string().max(200),
  currency: z.string().max(3),
  fee: centsSchema,
  pickup_time_estimated: timeSchema,
  dropoff_time_estimated: timeSchema,
});

export const doorDashDeliverySchema = z.object({
  external_delivery_id: z.string().max(200),
  // `quote` and anything new fail here, so they end as "unknown", never as a booked or a missing courier.
  delivery_status: z.enum(Object.keys(STATUS) as [keyof typeof STATUS, ...(keyof typeof STATUS)[]]),
  currency: optional(z.string().max(3)),
  fee: optional(centsSchema),
  pickup_time_estimated: optional(timeSchema),
  dropoff_time_estimated: optional(timeSchema),
  tracking_url: optional(z.string().max(500)),
  support_reference: optional(z.string().regex(/^[A-Za-z0-9-]{1,64}$/)),
  dasher_name: optional(z.string().max(200)),
  dasher_vehicle_make: optional(z.string().max(60)),
  dasher_vehicle_model: optional(z.string().max(60)),
});
export type DoorDashDelivery = z.infer<typeof doorDashDeliverySchema>;

export function doorDashSnapshot(d: DoorDashDelivery): DeliverySnapshot {
  return snapshotOf({
    externalId: d.external_delivery_id,
    providerDeliveryId: d.support_reference ?? d.external_delivery_id, // DoorDash has no other id; support asks for this one
    status: STATUS[d.delivery_status], courierFirstName: firstName(d.dasher_name),
    courierVehicle: cleanText([d.dasher_vehicle_make, d.dasher_vehicle_model].filter(Boolean).join(" "), 60) || null,
    trackingUrl: trackingLink(d.tracking_url, ["doordash.com"]), pickupEta: d.pickup_time_estimated, dropoffEta: d.dropoff_time_estimated,
    costCents: d.currency?.toUpperCase() === "CAD" ? d.fee : null, // `tax` and `tip` are separate fields
  });
}
