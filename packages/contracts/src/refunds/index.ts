// Issuing refunds (specs/04 §7, 08 §10, 09 §5, §12). The caller picks items or types an amount; the server works out the
// money. No PII: item names come from the order, the person is the pickup label the screen already shows.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";

const Version = z.number().int().min(0);
export const RefundReason = z.enum(["MISSING_ITEM", "WRONG_ITEM", "QUALITY", "LATE", "NOT_DELIVERED", "DUPLICATE", "GOODWILL", "OTHER"]);
/** Who was at fault. A restaurant's own refund is always RESTAURANT; staff choose (04 §7.1). */
export const RefundFault = z.enum(["RESTAURANT", "COURIER", "PLATFORM", "CUSTOMER"]);
export const RefundStatus = z.enum(["REQUESTED", "APPROVED", "SUBMITTED", "SUCCEEDED", "FAILED", "REJECTED", "UNKNOWN"]);

const Line = z.strictObject({ order_item_id: Uuid, quantity: z.number().int().min(1).max(99) });
export const RefundWantBody = z.union([
  z.strictObject({ lines: z.array(Line).min(1).max(50) }),
  z.strictObject({ amount_cents: z.number().int().min(1).max(10_000_000) }),
]);
export type RefundWantBody = z.infer<typeof RefundWantBody>;

export const RefundPreviewBody = z.strictObject({ want: RefundWantBody, fault: RefundFault.optional() });
export const RefundPreview = z.strictObject({
  amount_cents: z.number().int(),
  /** Left to refund on the order after this one. */
  left_after_cents: z.number().int(),
  /** NOW: sent at once. SECOND_PERSON: waits for a colleague. OWNER: over a manager's limit. */
  decision: z.enum(["NOW", "SECOND_PERSON", "OWNER"]),
  /** Staff only: what DJL Order gives back to the restaurant from its fee, and what is still owed on top. */
  fee_returned_cents: z.number().int().optional(),
  owed_to_restaurant_cents: z.number().int().optional(),
});
export type RefundPreview = z.infer<typeof RefundPreview>;

export const IssueRefundBody = z.strictObject({ expected_version: Version, want: RefundWantBody, reason: RefundReason });
export const StaffRefundBody = z.strictObject({ ...IssueRefundBody.shape, fault: RefundFault, note: z.string().trim().min(10).max(500) });
export const DecideRefundBody = z.strictObject({ approve: z.boolean(), note: z.string().trim().min(10).max(500) });

export const RefundRow = z.strictObject({
  refund_id: Uuid, amount_cents: z.number().int(), status: RefundStatus, reason: z.string().max(40), fault: z.string().max(20), created_at: IsoInstant,
  by: z.enum(["RESTAURANT", "MAPLE"]),
  /** Staff only, on a waiting refund: asked by the person looking, and whether they may approve it. */
  mine: z.boolean().optional(), may_approve: z.boolean().optional(),
});
export type RefundRow = z.infer<typeof RefundRow>;

export const RefundItem = z.strictObject({ order_item_id: Uuid, name: z.string().max(120), quantity_left: z.number().int().min(1) });

export const OrderRefunds = z.strictObject({
  order_id: Uuid, version: Version,
  /** Why nothing can be refunded now, or null. */
  blocked: z.enum(["NOT_CHARGED", "DISPUTED", "NOTHING_LEFT"]).nullable(),
  charged_cents: z.number().int(), refunded_cents: z.number().int(), left_cents: z.number().int(),
  items: z.array(RefundItem).max(50), refunds: z.array(RefundRow).max(50),
  /** The order was accepted and has not left yet, so it can still be canceled with everything refunded. */
  can_cancel: z.boolean(),
  /** The courier company bills this restaurant, so a courier's mistake is claimed from the company, by the restaurant, with
   *  this delivery number (04 §7.1). Absent when DJL Order pays the courier or none was booked. */
  /** DJL Order paid this much of the price (M11 §4.3), so a dish refunds a little less than it cost. Absent when nothing. */
  credit_cents: z.number().int().min(1).max(500).optional(),
  courier_claim: z.strictObject({ provider: z.enum(["UBER_DIRECT", "DOORDASH_DRIVE", "MOCK"]), delivery_number: z.string().max(200) }).optional(),
});
export type OrderRefunds = z.infer<typeof OrderRefunds>;

export const CannotFulfilBody = z.strictObject({ expected_version: Version, reason: z.enum(["ITEM_UNAVAILABLE", "STORE_CLOSED", "OTHER"]) });
export const StaffCancelBody = z.strictObject({ expected_version: Version, note: z.string().trim().min(10).max(500) });
