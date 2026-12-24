// Post-order tools (specs/06 §5.10–5.15). Results carry no PII beyond what the order's owner already gave us.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { McpCart } from "./cart.ts";
import { CartTokenInput, ChargedState, IdempotencyKeyInput, OrderStage, StoreSlug } from "./common.ts";

/** Linked users pass order_id; guests pass the cart_id and cart_token of the cart the order came from. */
export const OrderStatusInput = z.strictObject({
  order_id: Uuid.optional(),
  cart_id: Uuid.optional(),
  cart_token: CartTokenInput.optional(),
});

export const OrderStatusOutput = z.strictObject({
  order_id: Uuid.optional(),
  short_code: z.string().max(12).optional(),
  store_name: z.string().max(120),
  /** IANA zone of the store; show placed_at and eta in it. */
  store_timezone: z.string().max(64).optional(),
  stage: OrderStage,
  fulfillment: z.enum(["PICKUP", "DELIVERY"]),
  placed_at: IsoInstant.optional(),
  eta: IsoInstant.optional(),
  /** The same moment on the restaurant's clock: when it is ready (pickup) or arrives (delivery). */
  eta_local: z.string().max(20).optional(),
  /** AWAITING_PAYMENT only: the payment link ran out, so a new quote and link are needed. */
  link_expired: z.literal(true).optional(),
  pickup_code: z.string().max(8).optional(),
  /** Where to collect the order (the restaurant's own public address), until it is picked up. */
  pickup_address: z.string().max(200).optional(),
  /** Restaurant's own driver: the customer tells the driver this code at the door. */
  dropoff_code: z.string().regex(/^\d{4}$/).optional(),
  delivered_by: z.enum(["RESTAURANT", "COURIER"]).optional(),
  /** First name of whoever carries the order, once known. */
  courier_name: z.string().max(40).optional(),
  /** No courier was found: on the order page the customer can collect it instead, or cancel for a full refund. */
  no_courier: z.boolean().optional(),
  charged: ChargedState,
  total_cents: z.number().int(),
  items_summary: z.string().max(300),
  can_cancel: z.boolean(),
  test_order: z.boolean(),
  support_url: z.string().url().max(200),
  /** The restaurant could not take the order: open places of a similar kind near it (EC-080, EC-084). */
  alternatives: z.array(z.strictObject({ slug: StoreSlug, name: z.string().max(120), ready_in_min: z.number().int().optional() })).max(3).optional(),
});
export type OrderStatusOutput = z.infer<typeof OrderStatusOutput>;

export const ListMyOrdersInput = z.strictObject({
  cursor: z.string().max(100).optional(),
  page_size: z.number().int().min(1).max(10).default(5),
});

export const OrderSummary = z.strictObject({
  order_id: Uuid, store_name: z.string().max(120), store_slug: StoreSlug, placed_at: IsoInstant,
  total_cents: z.number().int(), stage: OrderStage, items_summary: z.string().max(300),
});
export type OrderSummary = z.infer<typeof OrderSummary>;

export const ListMyOrdersOutput = z.strictObject({ orders: z.array(OrderSummary).max(10), next_cursor: z.string().max(100).optional() });

export const ReorderInput = z.strictObject({ order_id: Uuid, idempotency_key: IdempotencyKeyInput.optional() });

export const ReorderChange = z.strictObject({
  item: z.string().max(120), change: z.enum(["PRICE_CHANGED", "UNAVAILABLE", "OPTION_UNAVAILABLE"]),
});
export type ReorderChange = z.infer<typeof ReorderChange>;

export const ReorderOutput = McpCart.extend({ changes: z.array(ReorderChange).max(50) });

export const CancelReason = z.enum(["CHANGED_MIND", "ORDERED_BY_MISTAKE", "TOO_SLOW", "OTHER"]);

export const CancelOrderInput = z.strictObject({
  order_id: Uuid.optional(),
  cart_id: Uuid.optional(),
  cart_token: CartTokenInput.optional(),
  reason: CancelReason,
  idempotency_key: IdempotencyKeyInput.optional(),
});

export const CancelOrderOutput = z.strictObject({
  result: z.enum(["CANCELED_NOT_CHARGED", "CANCEL_REQUESTED", "TOO_LATE"]),
  stage: OrderStage,
  message: z.string().max(300),
});
export type CancelOrderOutput = z.infer<typeof CancelOrderOutput>;

export const IssueCategory = z.enum(["MISSING_ITEM", "WRONG_ITEM", "QUALITY", "LATE", "NOT_DELIVERED", "ALLERGY_REACTION", "OTHER"]);

export const ReportIssueInput = z.strictObject({
  order_id: Uuid,
  category: IssueCategory,
  line_ids: z.array(Uuid).max(20).optional(),
  description: z.string().trim().min(1).max(1_000),
  idempotency_key: IdempotencyKeyInput.optional(),
});

export const ReportIssueOutput = z.strictObject({
  case_id: Uuid,
  priority: z.enum(["NORMAL", "HIGH", "URGENT"]),
  next_steps: z.string().max(400),
});

export const ListSavedAddressesInput = z.strictObject({});

export const ListSavedAddressesOutput = z.strictObject({
  /** Label + city + postal prefix only (06 §7): street lines never leave the account. */
  addresses: z.array(z.strictObject({
    address_id: Uuid, label: z.string().max(40).nullable(), city: z.string().max(80), postal_prefix: z.string().length(3),
    /** The one to offer first. */
    is_default: z.boolean(),
  })).max(20),
});

/** 05 §6.1: what the customer wants when no courier can be found. */
export const NoCourierChoice = z.enum(["PICKUP", "CANCEL"]);
export type NoCourierChoice = z.infer<typeof NoCourierChoice>;
