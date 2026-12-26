// PosOrderDTO → Square Order JSON for CreateOrder / CalculateOrder (specs/02 §10.3).
// Official-doc deltas from the spec (see https://developer.squareup.com/docs/orders-api/fulfillments):
// - "Orders with fulfillments appear on Square products only after they're paid for", so a ticket note alone never
//   reaches the kitchen; SquareAdapter.submitOrder also records an EXTERNAL payment and calls PayOrder.
// - DELIVERY fulfillments need recipient address + phone (or Square-managed courier fields) and do not show in Square
//   Order Manager without a partnership. DJL Order's courier collects the food, so a DJL Order DELIVERY order is sent as a
//   PICKUP fulfillment with a courier note — this also keeps addresses and phone numbers out of the POS.
// https://developer.squareup.com/reference/square/orders-api/create-order (idempotency_key max 192)
import { PosAdapterError } from "../posAdapterError.ts";
import type { PosOrderDTO } from "../types.ts";

export const SQUARE_SOURCE_NAME = "DJL Order";
export const EFFECT_KEY_METADATA = "maple_effect_key";
export const PAID_NOTE = "PAID via DJL Order — DO NOT CHARGE.";
/** Never the words themselves: they may be personal. An allergy must not go unseen in a kitchen that reads only Square (RT-210). */
export const CUSTOMER_NOTE = "CUSTOMER LEFT A NOTE: read it on the DJL Order tablet first.";
const MAX_IDEMPOTENCY_KEY = 192;
const MAX_METADATA_VALUE = 255;
const MAX_REFERENCE_ID = 40;
const MAX_QTY = 99;

function reject(message: string): never {
  throw new PosAdapterError("REJECTED", message);
}

/** First token only, capped: the POS gets a first name and nothing else (AGENTS §5 privacy). */
export function firstNameOnly(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first.slice(0, 30) || "Guest";
}

function quantity(q: number, what: string): string {
  if (!Number.isInteger(q) || q < 1 || q > MAX_QTY) reject(`${what} quantity must be an integer 1–${MAX_QTY}`);
  return String(q);
}

function prepDuration(minutes: number): string {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 24 * 60) reject("prepTimeMinutes out of range");
  return `PT${minutes}M`;
}

export function validateEffectKey(effectKey: string): void {
  if (effectKey.length === 0 || effectKey.length > Math.min(MAX_IDEMPOTENCY_KEY, MAX_METADATA_VALUE)) reject("effectKey length must be 1–192");
}

function pickupDetails(order: PosOrderDTO): Record<string, unknown> {
  const f = order.fulfillment;
  const note = [...(order.hasNotes ? [CUSTOMER_NOTE] : []), ...(f.type === "DELIVERY" ? ["DJL Order courier will collect."] : []), PAID_NOTE, `Order ${order.shortCode}.`].join(" ");
  const timing = f.readyAt ? { schedule_type: "SCHEDULED", pickup_at: f.readyAt } : { schedule_type: "ASAP", prep_time_duration: prepDuration(f.prepTimeMinutes) };
  return { recipient: { display_name: firstNameOnly(f.recipientFirstName) }, ...timing, note };
}

/** The Order object (without idempotency key). `forCalculation` omits fulfillment and metadata, which pricing ignores. */
export function buildSquareOrder(order: PosOrderDTO, locationId: string, effectKey: string, forCalculation = false): Record<string, unknown> {
  if (order.lines.length === 0) reject("order has no lines");
  if (order.shortCode.length === 0 || order.shortCode.length > MAX_REFERENCE_ID) reject("shortCode length must be 1–40");
  const lineItems = order.lines.map((line) => ({
    catalog_object_id: line.externalVariationId,
    quantity: quantity(line.quantity, "line"),
    ...(line.modifiers.length > 0
      ? { modifiers: line.modifiers.map((m) => ({ catalog_object_id: m.externalModifierId, quantity: quantity(m.quantity, "modifier") })) }
      : {}),
  }));
  const base = { location_id: locationId, reference_id: order.shortCode, source: { name: SQUARE_SOURCE_NAME }, line_items: lineItems };
  if (forCalculation) return base;
  return {
    ...base,
    state: "OPEN",
    ticket_name: `DJL Order ${order.shortCode}`,
    metadata: { [EFFECT_KEY_METADATA]: effectKey },
    fulfillments: [{ type: "PICKUP", state: "PROPOSED", pickup_details: pickupDetails(order) }],
  };
}
