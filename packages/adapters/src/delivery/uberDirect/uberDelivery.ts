// What we read from Uber's quote and delivery objects.
// Docs: https://github.com/uber/uber-direct-sdk/blob/main/src/deliveries/openapi.yaml (DeliveryQuoteResp, DeliveryResp) ·
// https://developer.uber.com/docs/deliveries/daas/references/api/webhooks/delivery-status-webhook (status meanings)
import { z } from "zod";
import { centsSchema, firstName, optional, snapshotOf, timeSchema, trackingLink } from "../courierFacts.ts";
import type { CourierStatus, DeliverySnapshot } from "../types.ts";

/** `ret_…` ids are the trip back to the restaurant, never the customer's delivery. */
export const UBER_DELIVERY_ID = /^del_[A-Za-z0-9_-]{1,120}$/;
const TRACKING_DOMAINS = ["uber.com", "ubereats.com"];
const VEHICLES: Readonly<Record<string, string>> = {
  bicycle: "Bike", car: "Car", van: "Van", truck: "Truck", scooter: "Scooter", motorcycle: "Motorcycle", walker: "Walker",
};

export const uberStatusSchema = z.enum(["pending", "pickup", "pickup_complete", "dropoff", "delivered", "canceled", "returned"]);

export const uberQuoteSchema = z.object({
  id: z.string().regex(/^dqt_[A-Za-z0-9_-]{1,200}$/),
  fee: centsSchema,
  currency: z.string().max(3).nullish(),
  currency_type: z.string().max(3).nullish(),
  expires: timeSchema,
  dropoff_eta: timeSchema,
  pickup_duration: z.number().min(0).max(100_000),
});

export const uberDeliverySchema = z.object({
  id: z.string().regex(UBER_DELIVERY_ID),
  status: uberStatusSchema,
  external_id: z.string().max(300).nullish(),
  live_mode: z.boolean().nullish(),
  courier_imminent: optional(z.boolean()),
  courier: optional(z.object({ name: optional(z.string().max(200)), vehicle_type: optional(z.string().max(40)) })),
  tracking_url: optional(z.string().max(500)),
  pickup_eta: optional(timeSchema),
  dropoff_eta: optional(timeSchema),
  fee: optional(centsSchema),
  tip: optional(centsSchema),
  currency: optional(z.string().max(3)),
});
export type UberDelivery = z.infer<typeof uberDeliverySchema>;

/** Of the account's own list, only whether its deliveries are live or test ones. */
export const uberListModeSchema = z.object({ data: z.array(z.object({ live_mode: z.boolean().nullish() })) });

/** `courier_imminent` = about a minute (80 m) from the next stop: the closest Uber has to "at the door". */
export function uberStatus(status: z.infer<typeof uberStatusSchema>, imminent: boolean | null): CourierStatus {
  switch (status) {
    case "pending": return "REQUESTED";
    case "pickup": return imminent ? "AT_PICKUP" : "ASSIGNED";
    case "pickup_complete": return "PICKED_UP";
    case "dropoff": return imminent ? "AT_DROPOFF" : "PICKED_UP";
    case "delivered": return "DELIVERED";
    case "canceled": return "CANCELED";
    case "returned": return "RETURNED";
  }
}

/** The courier's price without the tip. Uber says the fee of a create response includes the tip; for reads it says
 *  nothing, so with a tip a read gives null (unknown) and the cost from the create stays. Confirm with a test account. */
function costCents(d: UberDelivery, createdWithTip: number | null): number | null {
  if (d.fee === null || d.currency?.toLowerCase() !== "cad") return null;
  if (createdWithTip !== null) return d.fee >= createdWithTip ? d.fee - createdWithTip : null;
  return d.tip === 0 ? d.fee : null;
}

export function uberSnapshot(d: UberDelivery, externalId: string, createdWithTip: number | null = null): DeliverySnapshot {
  return snapshotOf({
    externalId, providerDeliveryId: d.id, status: uberStatus(d.status, d.courier_imminent),
    courierFirstName: firstName(d.courier?.name ?? null), courierVehicle: VEHICLES[d.courier?.vehicle_type?.toLowerCase() ?? ""] ?? null,
    trackingUrl: trackingLink(d.tracking_url, TRACKING_DOMAINS), pickupEta: d.pickup_eta, dropoffEta: d.dropoff_eta, costCents: costCents(d, createdWithTip),
  });
}
