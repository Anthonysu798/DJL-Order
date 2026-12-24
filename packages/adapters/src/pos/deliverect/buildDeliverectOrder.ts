// Our order → Deliverect's "Create Order" (tax exclusive, as they set up Canada), and its cancellation.
// - `channelOrderId` is our order's own id. Deliverect drops a second order with the same id without a word, so sending
//   again can never print a second ticket (their channel FAQ, "We got a 201, but the order never appeared").
// - Paid online, `due` 0, and only the food with its tax: the till's own total for these dishes. Our fee, the courier and
//   the tip are not the kitchen's sales. The prices are what the customer paid, never recomputed.
// - `courier` is our channel name: for the till, DJL Order delivers. With "restaurant" they would need the customer's
//   address and could book a courier of their own; the address never leaves us. First name only, no phone, no email.
// Docs: https://developers.deliverect.com/v3.0-ordering-experience/reference/create-channel-order ·
//       docs/payments · docs/how-to-process-taxes · v1.1-restaurants/docs/how-to-interpret-order-quantity (sub-items per dish)
import { PosAdapterError } from "../posAdapterError.ts";
import { firstNameOnly } from "../square/buildSquareOrder.ts";
import type { PosOrderDTO, PosOrderLine } from "../types.ts";
import { pluOfOption } from "./deliverectText.ts";

const EFFECT_KEY = /^pos:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const CANCEL = 100; // https://developers.deliverect.com/page/order-status

const reject = (message: string): never => { throw new PosAdapterError("REJECTED", message); };

export function channelOrderIdOf(effectKey: string): string {
  return EFFECT_KEY.exec(effectKey)?.[1] ?? reject("this effect key is not one of an order");
}

const utc = (d: Date): string => `${d.toISOString().slice(0, 19)}Z`;
const count = (q: number): number => (Number.isInteger(q) && q >= 1 && q <= 99 ? q : reject("quantity must be 1–99"));
const cents = (n: number): number => (Number.isSafeInteger(n) ? n : reject("price must be whole cents"));

function itemOf(line: PosOrderLine) {
  return {
    plu: line.externalVariationId, name: line.name.slice(0, 200), price: cents(line.priceCents), quantity: count(line.quantity),
    subItems: line.modifiers.map((m) => ({ plu: pluOfOption(m.externalModifierId) ?? reject("a choice has no PLU"), name: m.name.slice(0, 200), price: cents(m.priceCents), quantity: count(m.quantity), subItems: [] })),
  };
}

export function buildDeliverectOrder(order: PosOrderDTO, effectKey: string, channelName: string): Record<string, unknown> {
  if (order.lines.length === 0) reject("order has no lines");
  const items = order.lines.map(itemOf);
  const sum = items.reduce((n, i) => n + (i.price + i.subItems.reduce((m, s) => m + s.price * s.quantity, 0)) * i.quantity, 0);
  if (sum !== order.foodSubtotalCents) reject("the dishes don't add up to the order's food total"); // never print another price than the one paid
  const f = order.fulfillment;
  const ready = f.readyAt ? new Date(f.readyAt) : new Date(order.placedAt.getTime() + f.prepTimeMinutes * 60_000);
  return {
    channelOrderId: channelOrderIdOf(effectKey), channelOrderDisplayId: order.shortCode, orderType: f.type === "DELIVERY" ? 2 : 1,
    deliveryIsAsap: true, // every order here is for now; there are no orders for later
    pickupTime: utc(ready), estimatedPickupTime: utc(ready), placedTime: utc(order.placedAt),
    courier: channelName, decimalDigits: 2, orderIsAlreadyPaid: true, payment: { amount: cents(order.foodSubtotalCents + order.foodTaxCents), type: 0, due: 0 },
    taxes: [{ taxClassId: 0, name: "taxes", total: cents(order.foodTaxCents) }], items, includeCutlery: order.cutlery, numberOfCustomers: 1,
    customer: { name: firstNameOnly(f.recipientFirstName) }, note: order.hasNotes ? "The customer left a note: see the order on your DJL Order tablet." : "",
  };
}

export function buildDeliverectCancel(channelOrderId: string, shortCode: string): Record<string, unknown> {
  return { channelOrderId, channelOrderDisplayId: shortCode, cancellationReason: "Canceled on DJL Order", status: CANCEL };
}
