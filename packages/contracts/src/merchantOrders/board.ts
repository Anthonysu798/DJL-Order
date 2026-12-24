// Live order board wire shapes (specs/08 §4, §10). Customer data on the board is the pickup name (first name + last
// initial) only: no phone, email or address reaches the board (08 §4.8, AGENTS §5 Privacy).
import { z } from "zod";
import { PublicAllergens } from "../catalog/index.ts";
import { IsoInstant, MemberRole, Uuid } from "../auth/index.ts";
import { DriverProblem } from "../drivers/index.ts";

export const BoardStatus = z.enum(["PLACED", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED", "COMPLETED", "REJECTED", "EXPIRED", "CANCELED"]);
export const BoardChannel = z.enum(["WEB", "APP", "CHATGPT", "CLAUDE", "OTHER_MCP"]);

export const BoardItem = z.strictObject({
  order_item_id: Uuid,
  name: z.string().max(120),
  quantity: z.number().int().min(1),
  options: z.array(z.string().max(160)).max(30),
  /** One answer per entry of `options`, as the menu said when the order was placed; UNKNOWN is not "none" (S3). */
  option_allergens: z.array(PublicAllergens).max(30),
  instructions: z.string().max(200).nullable(),
  for_person: z.string().max(40).nullable(),
});

/** The courier company bills the restaurant itself for this delivery (M11 §4.6). `extra_cents`: above what the customer paid for it. */
export const OwnCourierBill = z.strictObject({ company: z.enum(["UBER_DIRECT", "DOORDASH_DRIVE", "MOCK"]), extra_cents: z.number().int().min(0) });
export type OwnCourierBill = z.infer<typeof OwnCourierBill>;

/** Who carries a delivery order and how far it is. First name only; no phone, address or code (08 §4.8). */
export const BoardDelivery = z.strictObject({
  by: z.enum(["COURIER", "OWN_DRIVER"]),
  step: z.enum(["WAITING", "ASSIGNED", "ARRIVED", "ON_THE_WAY", "DELIVERED", "NOT_DELIVERED"]),
  driver_id: Uuid.nullable(),
  person: z.string().max(40).nullable(),
  /** When they reach the store, then when they reach the customer; null when nobody has said. */
  eta: IsoInstant.nullable(),
  /** An own-driver order before pickup, or a courier order nobody took ("Deliver ourselves"). */
  can_assign: z.boolean(),
  /** The courier now costs this much more than the order paid, over $1.00, and the restaurant pays the courier itself: it may
   *  book anyway (M11 §4.6). Absent = no question open. */
  price_rise_cents: z.number().int().positive().optional(),
  /** Absent: DJL Order pays the courier, the restaurant's own driver goes, or no courier is booked yet. */
  own_bill: OwnCourierBill.optional(),
  problems: z.array(DriverProblem).max(4),
});
export type BoardDelivery = z.infer<typeof BoardDelivery>;

export const BoardOrder = z.strictObject({
  order_id: Uuid,
  store_id: Uuid,
  short_code: z.string().max(12),
  version: z.number().int(),
  status: BoardStatus,
  payment_status: z.string().max(20),
  pos_status: z.string().max(20),
  fulfillment_type: z.enum(["PICKUP", "DELIVERY"]),
  channel: BoardChannel,
  customer_label: z.string().max(60),
  items: z.array(BoardItem).max(50),
  item_count: z.number().int(),
  kitchen_note: z.string().max(500).nullable(),
  /** True when the kitchen note mentions an allergy keyword (EN/FR/ZH): print it red (08 §4.8). */
  allergy_flag: z.boolean(),
  /** Cutlery and napkins asked for (S7); the ticket says so either way. */
  cutlery: z.boolean(),
  total_cents: z.number().int(),
  subtotal_cents: z.number().int(),
  placed_at: IsoInstant,
  accept_deadline_at: IsoInstant,
  accepted_at: IsoInstant.nullable(),
  promised_ready_at: IsoInstant.nullable(),
  prep_adjustments: z.number().int(),
  /** The customer asked to cancel after acceptance (EC-163): the board asks staff to decide. */
  cancel_requested: z.boolean(),
  delivery: BoardDelivery.nullable(),
  /** Messages from DJL Order's support team about this order (09 §5). The words are read when opened. */
  messages: z.number().int(),
  test_order: z.boolean(),
});
export type BoardOrder = z.infer<typeof BoardOrder>;

/** What the board needs to know about each store on it: the badge, its clock, its prep default and what this person may do. */
export const BoardStore = z.strictObject({
  store_id: Uuid, name: z.string(), timezone: z.string(), role: MemberRole, prep_time_minutes: z.number().int(), busy_extra_minutes: z.number().int(),
});
export type BoardStore = z.infer<typeof BoardStore>;

export const BoardQuery = z.strictObject({
  /** Left out: every store this person works at ("All stores", MRC-018). */
  store_id: Uuid.optional(),
  view: z.enum(["live", "today", "missed"]).default("live"),
});

/** An order that is off, but whose ticket we couldn't take back: "Cancel it in your POS too" (02 §10.9). */
export const TillCancel = z.strictObject({ order_id: Uuid, store_id: Uuid, short_code: z.string().max(12) });
export type TillCancel = z.infer<typeof TillCancel>;

export const BoardResponse = z.strictObject({
  orders: z.array(BoardOrder).max(200),
  stores: z.array(BoardStore).max(50),
  completed_today: z.strictObject({ count: z.number().int(), total_cents: z.number().int() }),
  missed_today: z.number().int(),
  cancel_at_till: z.array(TillCancel).max(50),
  last_event_id: z.string().max(20),
  server_time: IsoInstant,
});
export type BoardResponse = z.infer<typeof BoardResponse>;

/** SSE frame data (08 §4.6). The board re-reads the order from the snapshot; events carry ids, not content. */
export const BoardEvent = z.strictObject({
  id: z.string().max(20),
  type: z.enum(["order.placed", "order.updated", "order.canceled", "store.updated", "heartbeat"]),
  order_id: Uuid.optional(),
  at: IsoInstant,
});
export type BoardEvent = z.infer<typeof BoardEvent>;
