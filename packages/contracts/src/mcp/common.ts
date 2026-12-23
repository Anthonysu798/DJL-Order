// Shared pieces of the MCP tool contracts (specs/06 §5). Stores are addressed by slug and menu entries by stable key,
// the same ids carts and the REST API use (DECISIONS-LOG 2026-12-21 "MCP ids").
import { z } from "zod";
import { Uuid } from "../auth/index.ts";

/** 06 §5: every write tool takes an optional idempotency key; absent, the server derives one. */
export const IdempotencyKeyInput = z.string().regex(/^[A-Za-z0-9_.:-]{8,128}$/);
/** 06 §4: the guest cart token (32 random bytes, base64url). Never echoed back after create_cart. */
export const CartTokenInput = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const StoreSlug = z.string().regex(/^[a-z0-9][a-z0-9-]{1,59}$/);

/** What the customer sees an order as (06 §5.10). Derived from the order's independent status dimensions. */
export const OrderStage = z.enum([
  "AWAITING_PAYMENT", "WAITING_FOR_RESTAURANT", "PREPARING", "READY_FOR_PICKUP", "COURIER_ON_THE_WAY_TO_RESTAURANT",
  "OUT_FOR_DELIVERY", "DELIVERED", "COMPLETED", "CANCELED", "REFUNDED", "PAYMENT_ISSUE",
]);
export type OrderStage = z.infer<typeof OrderStage>;

export const CardBrand = z.enum(["visa", "mastercard", "amex", "discover", "diners", "jcb", "unionpay", "other"]);
export type CardBrand = z.infer<typeof CardBrand>;

export const ChargedState = z.enum(["NOT_CHARGED", "AUTHORIZED_HOLD", "CHARGED", "PARTIALLY_REFUNDED", "REFUNDED"]);
export type ChargedState = z.infer<typeof ChargedState>;

/** Tool error body (06 §5): fix_hint is a server-authored constant telling the agent what to do next. */
export const McpToolError = z.strictObject({
  code: z.string().max(40),
  message: z.string().max(300),
  retryable: z.boolean(),
  fix_hint: z.string().max(300),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type McpToolError = z.infer<typeof McpToolError>;

export const OrderRef = z.strictObject({ order_id: Uuid });
