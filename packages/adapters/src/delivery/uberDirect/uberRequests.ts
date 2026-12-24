// Request bodies for Uber Direct, with only what 05 §4.2 allows.
// Docs: https://github.com/uber/uber-direct-sdk/blob/main/src/deliveries/openapi.yaml (DeliveryQuoteReq, DeliveryReq) ·
// https://developer.uber.com/docs/deliveries/faq (address format) · https://developer.uber.com/docs/deliveries/guides/robocourier
import { centsToSend, cleanText, futureTime } from "../courierFacts.ts";
import { DeliveryAdapterError, type DeliveryCreateRequest, type DeliveryQuoteRequest, type UberDirectAccountRef } from "../types.ts";

const NOTES_MAX = 280; // pickup_notes and dropoff_notes maxLength

interface Address { readonly line1?: string; readonly line2?: string | null; readonly city?: string; readonly province: string; readonly postalCode: string }

/** A JSON string inside the JSON body, as Uber asks; the unit is its own street_address element. One builder for quote
 *  and create: Uber refuses a create whose address is written differently from its quote ("delivery location changed"). */
function address(a: Address): string {
  if (!a.line1 || !a.city) throw new DeliveryAdapterError("REJECTED", "address_required");
  const street = [a.line1, a.line2 ?? ""].map((s) => cleanText(s, 200)).filter(Boolean);
  return JSON.stringify({ street_address: street, city: cleanText(a.city, 100), state: a.province, zip_code: a.postalCode, country: "CA" });
}

const storeField = (account: UberDirectAccountRef) => (account.externalStoreId ? { external_store_id: account.externalStoreId } : {});

export function uberQuoteBody(req: DeliveryQuoteRequest, account: UberDirectAccountRef, now: Date) {
  return {
    pickup_address: address({ ...req.pickup, line1: req.pickup.addressLine1 }), pickup_latitude: req.pickup.lat, pickup_longitude: req.pickup.lng,
    dropoff_address: address(req.dropoff), dropoff_latitude: req.dropoff.lat, dropoff_longitude: req.dropoff.lng,
    pickup_ready_dt: futureTime(req.pickupReadyAt, now), manifest_total_value: centsToSend(req.orderValueCents), ...storeField(account),
  };
}

export function uberCreateBody(req: DeliveryCreateRequest, account: UberDirectAccountRef, now: Date) {
  const { pickup, dropoff } = req;
  const pickupNotes = cleanText(pickup.instructions ?? "", NOTES_MAX);
  const dropoffNotes = cleanText(dropoff.notes ?? "", NOTES_MAX);
  return {
    // Both guards against a second courier: the key (remembered for 60 minutes by default) and our id, which together
    // with manifest_reference must be unique with no time limit given.
    idempotency_key: req.externalId, external_id: req.externalId, manifest_reference: cleanText(req.reference, 100),
    ...(req.quoteId ? { quote_id: req.quoteId } : {}), ...storeField(account),
    pickup_name: cleanText(pickup.name, 100), pickup_address: address({ ...pickup, line1: pickup.addressLine1 }), pickup_phone_number: pickup.phone,
    pickup_latitude: pickup.lat, pickup_longitude: pickup.lng, ...(pickupNotes ? { pickup_notes: pickupNotes } : {}),
    dropoff_name: cleanText(dropoff.contactName, 100), dropoff_address: address(dropoff), dropoff_phone_number: dropoff.contactPhone,
    dropoff_latitude: dropoff.lat, dropoff_longitude: dropoff.lng, ...(dropoffNotes ? { dropoff_notes: dropoffNotes } : {}),
    // Nobody there: food is thrown away, not driven back for a return fee (05 §4.2).
    deliverable_action: dropoff.contactless ? "deliverable_action_leave_at_door" : "deliverable_action_meet_at_door",
    undeliverable_action: dropoff.contactless ? "leave_at_door" : "discard",
    pickup_ready_dt: futureTime(req.pickupReadyAt, now),
    manifest_items: req.items.map((i) => ({ name: cleanText(i.name, 200), quantity: i.quantity })),
    manifest_total_value: centsToSend(req.orderValueCents), tip: centsToSend(req.tipCents),
    ...(account.livemode ? {} : { test_specifications: { robo_courier_specification: { mode: "auto" } } }),
  };
}
