// Board projections (08 §4). Only the pickup name (first name + last initial) reaches the board; phone, email and
// address never do (08 §4.8). Kitchen notes are customer text: shown as data, flagged red when they mention allergies.
import type { BoardDelivery, BoardOrder } from "@maple/contracts";
import type { ClientBase } from "pg";
import { ownBillOf } from "../payments/index.ts";

const ALLERGY = /(allerg|peanut|tree ?nut|gluten|celiac|coeliac|shellfish|lactose|sesame|arachide|noix|过敏|花生|坚果|麸质|贝类|海鲜)/i;
const CHANNELS = new Set(["WEB", "APP", "CHATGPT", "CLAUDE", "OTHER_MCP"]);

export const LIVE_STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY"] as const;

interface OrderRow {
  id: string; store_id: string; short_code: string; version: number; fulfillment_status: BoardOrder["status"]; payment_status: string; pos_status: string;
  fulfillment_type: "PICKUP" | "DELIVERY"; channel: string; customer_name_for_pickup: string; kitchen_notes: string | null;
  total_cents: string; subtotal_cents: string; placed_at: Date; accept_deadline_at: Date; accepted_at: Date | null;
  promised_ready_at: Date | null; prep_adjustments: number; livemode: boolean; cutlery: boolean; cancel_requested: boolean;
  delivery_mode: string | null; delivery_status: string | null; driver_id: string | null; person: string | null; pickup_eta: Date | null; dropoff_eta: Date | null; no_courier: boolean; price_rise: string | null; bill_company: NonNullable<BoardDelivery["own_bill"]>["company"] | null; bill_extra: string | null; problems: string[]; messages: number;
}

interface ItemRow {
  id: string; order_id: string; name: string; quantity: number; options: { name: string; quantity?: number; allergens?: Exclude<BoardOrder["items"][number]["option_allergens"][number], "UNKNOWN"> | null }[];
  special_instructions: string | null; for_person: string | null;
}

export const ORDER_COLUMNS = `o.id, o.store_id, o.short_code, o.version, o.fulfillment_status, o.payment_status, o.pos_status, o.fulfillment_type, o.channel,
  o.customer_name_for_pickup, o.kitchen_notes, o.total_cents, o.subtotal_cents, o.placed_at, o.accept_deadline_at, o.accepted_at,
  o.promised_ready_at, o.prep_adjustments, o.livemode, o.cutlery,
  EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.type = 'order.cancel_requested'
    AND NOT EXISTS (SELECT 1 FROM order_events a WHERE a.order_id = o.id AND a.type = 'order.cancel_request_answered' AND a.id > e.id))
    AS cancel_requested,
  (SELECT count(*)::int FROM store_support_messages(o.id)) AS messages,
  o.delivery_mode, dl.status AS delivery_status, dl.driver_id, dl.courier_first_name AS person, dl.pickup_eta, dl.dropoff_eta, dl.price_rise_cents::text AS price_rise, bill.company AS bill_company, bill.extra AS bill_extra,
  (o.fulfillment_type = 'DELIVERY' AND EXISTS (SELECT 1 FROM order_exceptions x WHERE x.order_id = o.id AND x.type = 'DELIVERY_NO_COURIER' AND x.status <> 'RESOLVED')) AS no_courier,
  COALESCE((SELECT array_agg(DISTINCT v.data ->> 'kind') FROM delivery_events v WHERE v.delivery_id = dl.id AND v.status = 'PROBLEM'), '{}') AS problems`;
const LATEST_DELIVERY = `LEFT JOIN LATERAL (SELECT d.id, d.status, d.driver_id, d.courier_first_name, d.pickup_eta, d.dropoff_eta, d.price_rise_cents FROM deliveries d WHERE d.order_id = o.id ORDER BY d.attempt DESC LIMIT 1) dl ON true
  LEFT JOIN LATERAL (${ownBillOf("o.id")}) bill ON true`;

const STEP: Readonly<Record<string, BoardDelivery["step"]>> = {
  ASSIGNED: "ASSIGNED", AT_PICKUP: "ARRIVED", PICKED_UP: "ON_THE_WAY", AT_DROPOFF: "ON_THE_WAY", DELIVERED: "DELIVERED", FAILED: "NOT_DELIVERED", RETURNED: "NOT_DELIVERED",
};
/** Someone is coming to the store: their arrival there matters. On the road: their arrival at the door. */
const etaOf = (o: OrderRow, step: BoardDelivery["step"]) => (step === "ASSIGNED" ? o.pickup_eta : step === "ON_THE_WAY" ? o.dropoff_eta : null)?.toISOString() ?? null;
const BEFORE_PICKUP: readonly string[] = ["ACCEPTED", "PREPARING", "READY"];

function deliveryOf(o: OrderRow): BoardDelivery | null {
  if (o.fulfillment_type !== "DELIVERY") return null;
  const own = o.delivery_mode === "MERCHANT_DRIVERS";
  const waiting = BEFORE_PICKUP.includes(o.fulfillment_status);
  const reached = STEP[o.delivery_status ?? ""] ?? "WAITING";
  const step = waiting && reached === "NOT_DELIVERED" ? "WAITING" : reached; // a failed attempt before pickup: someone else is needed
  return {
    by: own ? "OWN_DRIVER" : "COURIER", step,
    driver_id: own ? o.driver_id : null, person: step === "WAITING" ? null : o.person?.slice(0, 40) ?? null, eta: etaOf(o, step),
    can_assign: waiting && (own || o.no_courier), ...(waiting && !own && o.price_rise ? { price_rise_cents: Number(o.price_rise) } : {}), ...(o.bill_company ? { own_bill: { company: o.bill_company, extra_cents: Number(o.bill_extra ?? 0) } } : {}), problems: o.problems as BoardDelivery["problems"],
  };
}

async function itemsFor(tx: ClientBase, orderIds: readonly string[]): Promise<Map<string, ItemRow[]>> {
  const { rows } = await tx.query<ItemRow>(
    `SELECT i.id, i.order_id, i.name, i.quantity - COALESCE(r.quantity, 0) AS quantity, i.options, i.special_instructions, i.for_person
     FROM order_items i LEFT JOIN order_item_removals r ON r.order_item_id = i.id
     WHERE i.order_id = ANY($1::uuid[]) ORDER BY i.order_id, i.id`, [orderIds]);
  const byOrder = new Map<string, ItemRow[]>();
  for (const row of rows) {
    if (row.quantity <= 0) continue; // removed at acceptance (accept with changes)
    byOrder.set(row.order_id, [...(byOrder.get(row.order_id) ?? []), row]);
  }
  return byOrder;
}

function toBoard(o: OrderRow, items: readonly ItemRow[]): BoardOrder {
  return {
    order_id: o.id, store_id: o.store_id, short_code: o.short_code, version: o.version, status: o.fulfillment_status, payment_status: o.payment_status,
    pos_status: o.pos_status, fulfillment_type: o.fulfillment_type,
    channel: (CHANNELS.has(o.channel) ? o.channel : "OTHER_MCP") as BoardOrder["channel"],
    customer_label: o.customer_name_for_pickup.slice(0, 60),
    items: items.slice(0, 50).map((i) => ({
      order_item_id: i.id, name: i.name.slice(0, 120), quantity: i.quantity,
      options: i.options.slice(0, 30).map((op) => ((op.quantity ?? 1) > 1 ? `${op.quantity}× ${op.name}` : op.name).slice(0, 160)),
      option_allergens: i.options.slice(0, 30).map((op) => op.allergens ?? "UNKNOWN"), // S3: orders from before we kept it say nothing
      instructions: i.special_instructions?.slice(0, 200) ?? null, for_person: i.for_person?.slice(0, 40) ?? null,
    })),
    item_count: items.reduce((n, i) => n + i.quantity, 0),
    kitchen_note: o.kitchen_notes?.slice(0, 500) ?? null,
    allergy_flag: [o.kitchen_notes, ...items.map((i) => i.special_instructions)].some((t) => t !== null && ALLERGY.test(t)),
    cutlery: o.cutlery,
    total_cents: Number(o.total_cents), subtotal_cents: Number(o.subtotal_cents),
    placed_at: o.placed_at.toISOString(), accept_deadline_at: o.accept_deadline_at.toISOString(),
    accepted_at: o.accepted_at?.toISOString() ?? null, promised_ready_at: o.promised_ready_at?.toISOString() ?? null,
    prep_adjustments: o.prep_adjustments, cancel_requested: o.cancel_requested, delivery: deliveryOf(o), messages: o.messages, test_order: !o.livemode,
  };
}

/** Orders matching `where` (with `$1` = store id), board-shaped. RLS limits rows to the caller's merchants. */
export async function boardOrders(tx: ClientBase, where: string, params: readonly unknown[], limit = 200): Promise<BoardOrder[]> {
  const { rows } = await tx.query<OrderRow>(`SELECT ${ORDER_COLUMNS} FROM orders o ${LATEST_DELIVERY} WHERE ${where} LIMIT ${limit}`, [...params]);
  const items = await itemsFor(tx, rows.map((r) => r.id));
  return rows.map((r) => toBoard(r, items.get(r.id) ?? []));
}

export async function boardOrder(tx: ClientBase, orderId: string): Promise<BoardOrder | null> {
  return (await boardOrders(tx, "o.id = $1", [orderId], 1))[0] ?? null;
}
