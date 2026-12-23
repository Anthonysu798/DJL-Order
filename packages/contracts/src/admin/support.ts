// Support inbox and conversations (specs/09 §5). The list has no customer words or details; the case page has their
// words, a first name and masked contacts. Full contacts stay behind the audited reveal (09 §12).
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";

export const SupportStatus = z.enum(["OPEN", "WAITING_CUSTOMER", "WAITING_MERCHANT", "RESOLVED", "CLOSED"]);
export type SupportStatus = z.infer<typeof SupportStatus>;
export const SupportCategory = z.enum(["MISSING_ITEM", "WRONG_ITEM", "QUALITY", "LATE", "NOT_DELIVERED", "PAYMENT", "ACCOUNT", "ALLERGY", "SAFETY", "OTHER"]);
export type SupportCategory = z.infer<typeof SupportCategory>;
export const SupportPriority = z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]);
export const SupportThread = z.enum(["CUSTOMER", "RESTAURANT", "INTERNAL"]);
export type SupportThread = z.infer<typeof SupportThread>;

export const SupportQuery = z.strictObject({
  /** ACTIVE = everything not finished; LIVE_ORDERS = active, and the order is still running. */
  view: z.enum(["ACTIVE", "LIVE_ORDERS", "WAITING_MERCHANT", "WAITING_CUSTOMER", "DONE"]).default("ACTIVE"),
  category: SupportCategory.optional(), store_id: Uuid.optional(),
});
export type SupportQuery = z.infer<typeof SupportQuery>;
export const SupportCaseRow = z.strictObject({
  id: Uuid, order_id: Uuid.nullable(), short_code: z.string().max(12).nullable(), store_name: z.string().max(120).nullable(), category: SupportCategory,
  priority: SupportPriority, status: SupportStatus, channel: z.string().max(20), created_at: IsoInstant, last_message_at: IsoInstant.nullable(),
  /** The customer wrote last, or nobody has answered yet. */
  needs_reply: z.boolean(), assigned: z.boolean(), assigned_to_me: z.boolean(), order_running: z.boolean(), version: z.number().int(),
});
export type SupportCaseRow = z.infer<typeof SupportCaseRow>;
export const SupportCaseList = z.strictObject({ cases: z.array(SupportCaseRow).max(200), server_time: IsoInstant });
export type SupportCaseList = z.infer<typeof SupportCaseList>;

export const SupportMessage = z.strictObject({ id: Uuid, thread: SupportThread, author: z.enum(["CUSTOMER", "STAFF"]), mine: z.boolean(), body: z.string().max(2000), sent_at: IsoInstant });
export type SupportMessage = z.infer<typeof SupportMessage>;
export const SupportCaseDetail = SupportCaseRow.extend({
  description: z.string().max(2000).nullable(), messages: z.array(SupportMessage).max(500),
  /** Photo ids, oldest first; the picture itself is `…/cases/{id}/photos/{photo}`. */
  photos: z.array(Uuid).max(3),
  customer: z.strictObject({
    first_name: z.string().max(40).nullable(), email_masked: z.string().max(80).nullable(), phone_masked: z.string().max(20).nullable(),
    orders: z.number().int(), refunds_90d: z.number().int(),
  }).nullable(),
});
export type SupportCaseDetail = z.infer<typeof SupportCaseDetail>;
export const SupportMessageBody = z.strictObject({ thread: SupportThread, body: z.string().trim().min(1).max(2000) });
export type SupportMessageBody = z.infer<typeof SupportMessageBody>;
export const SupportCaseAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("take"), expected_version: z.number().int().min(0) }),
  z.strictObject({ action: z.literal("close"), expected_version: z.number().int().min(0), reason: z.string().trim().min(10).max(500) }),
  z.strictObject({ action: z.literal("reopen"), expected_version: z.number().int().min(0), reason: z.string().trim().min(10).max(500) }),
]);
export type SupportCaseAction = z.infer<typeof SupportCaseAction>;

/** What the customer sees on their own order: what they reported and our answers. */
export const OrderSupportThread = z.strictObject({
  cases: z.array(z.strictObject({
    id: Uuid, category: SupportCategory, status: z.enum(["OPEN", "ANSWERED", "DONE"]), opened_at: IsoInstant, description: z.string().max(2000).nullable(),
    may_reply: z.boolean(), messages: z.array(z.strictObject({ id: Uuid, from_us: z.boolean(), body: z.string().max(2000), sent_at: IsoInstant })).max(500),
  })).max(50),
});
export type OrderSupportThread = z.infer<typeof OrderSupportThread>;
export const OrderSupportReply = z.strictObject({ case_id: Uuid, body: z.string().trim().min(1).max(1000) });
export type OrderSupportReply = z.infer<typeof OrderSupportReply>;
/** Our messages to the restaurant about one order, newest first. */
export const StoreOrderMessages = z.strictObject({ messages: z.array(z.strictObject({ id: Uuid, body: z.string().max(2000), sent_at: IsoInstant })).max(20) });
export type StoreOrderMessages = z.infer<typeof StoreOrderMessages>;
