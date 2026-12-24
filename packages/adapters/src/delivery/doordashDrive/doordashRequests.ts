// Request bodies for DoorDash Drive, with only what 05 §4.2 allows.
// Docs: https://developer.doordash.com/en-US/api/drive/ (Create Quote, Create Delivery) ·
// https://developer.doordash.com/en-US/docs/drive/how_to/return_to_pickup (action_if_undeliverable)
import { centsToSend, cleanText, futureTime } from "../courierFacts.ts";
import { DeliveryAdapterError, type DeliveryCreateRequest, type DeliveryQuoteRequest, type DoorDashDriveAccountRef } from "../types.ts";

const NOTES_MAX = 280;

interface Address { readonly line1?: string; readonly line2?: string | null; readonly city?: string; readonly province: string; readonly postalCode: string }

function address(a: Address): string {
  if (!a.line1 || !a.city) throw new DeliveryAdapterError("REJECTED", "address_required");
  return [a.line1, a.line2 ?? "", a.city, `${a.province} ${a.postalCode}`, "Canada"].map((s) => cleanText(s, 200)).filter(Boolean).join(", ");
}

/** Business and store ids only work as a pair; with them DoorDash uses the store's saved address. */
const storeFields = (account: DoorDashDriveAccountRef) => (account.externalStoreId
  ? { pickup_external_business_id: account.externalCustomerId, pickup_external_store_id: account.externalStoreId } : {});

/** "Maria L." → given and family name, without the characters DoorDash refuses. */
function contact(name: string): { dropoff_contact_given_name: string; dropoff_contact_family_name?: string } {
  const [given = "", ...rest] = cleanText(name.replace(/[~`@#$%^&*+=?;[{\]}]/g, " "), 100).split(" ");
  const family = rest.join(" ");
  return { dropoff_contact_given_name: given || "Customer", ...(family ? { dropoff_contact_family_name: family } : {}) };
}

export function doorDashQuoteBody(req: DeliveryQuoteRequest, externalId: string, account: DoorDashDriveAccountRef, now: Date) {
  return {
    external_delivery_id: externalId, ...storeFields(account),
    pickup_address: address({ ...req.pickup, line1: req.pickup.addressLine1 }), dropoff_address: address(req.dropoff),
    order_value: centsToSend(req.orderValueCents), pickup_time: futureTime(req.pickupReadyAt, now),
  };
}

export function doorDashCreateBody(req: DeliveryCreateRequest, account: DoorDashDriveAccountRef, now: Date) {
  const { pickup, dropoff } = req;
  const pickupNotes = cleanText(pickup.instructions ?? "", NOTES_MAX);
  // The reference shows /^[A-Za-z0-9_-]{3,64}$/ for this field next to an example with spaces; we follow the example.
  const dropoffNotes = cleanText(dropoff.notes ?? "", NOTES_MAX);
  return {
    external_delivery_id: req.externalId, ...storeFields(account),
    pickup_address: address({ ...pickup, line1: pickup.addressLine1 }), pickup_business_name: cleanText(pickup.name, 100), pickup_phone_number: pickup.phone,
    pickup_reference_tag: cleanText(req.reference, 100), ...(pickupNotes ? { pickup_instructions: pickupNotes } : {}),
    dropoff_address: address(dropoff), dropoff_phone_number: dropoff.contactPhone, ...contact(dropoff.contactName),
    ...(dropoffNotes ? { dropoff_instructions: dropoffNotes } : {}),
    // DoorDash texts the customer unless told not to. We send our own updates, so the phone is for the courier only.
    dropoff_contact_send_notifications: false,
    contactless_dropoff: dropoff.contactless, action_if_undeliverable: "dispose",
    order_value: centsToSend(req.orderValueCents), tip: centsToSend(req.tipCents), pickup_time: futureTime(req.pickupReadyAt, now),
    items: req.items.map((i) => ({ name: cleanText(i.name, 200), quantity: i.quantity })),
  };
}
