// Admin exception queue and order timeline (specs/09 §4, §12). Masked by design: no customer name, phone, email or
// address appears in any admin read model here; revealing PII is a separate audited call (09 §12, not in M5).
import { z } from "zod";
import { OwnCourierBill } from "../merchantOrders/index.ts";
import { IsoInstant, Uuid } from "../auth/index.ts";

export const ExceptionType = z.enum([
  "PAYMENT_UNKNOWN", "PAYMENT_MISMATCH", "CAPTURE_FAILED", "POS_UNKNOWN", "POS_FAILED", "POS_PRICE_MISMATCH", "DELIVERY_NO_COURIER",
  "DELIVERY_FAILED", "DELIVERY_UNKNOWN", "REFUND_UNKNOWN", "REFUND_FAILED", "DISPUTE_OPENED", "LATE_ORDER", "ALLERGY_REPORT", "CUSTOMER_REPORT",
  "SAFETY_STOP", "WEBHOOK_CONFLICT", "DELIVERY_PRICE", "CREDIT_MISMATCH", "CREDIT_REPEAT",
]);
export const ExceptionStatus = z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]);

export const ExceptionRow = z.strictObject({
  id: Uuid, type: ExceptionType, severity: z.enum(["P0", "P1", "P2", "P3"]), status: ExceptionStatus,
  order_id: Uuid.nullable(), short_code: z.string().max(12).nullable(), /** Null when a payment event belongs to no restaurant of ours (WEBHOOK_CONFLICT). */
  store_id: Uuid.nullable(), store_name: z.string().max(120),
  created_at: IsoInstant, sla_due_at: IsoInstant, overdue: z.boolean(), assigned_to_me: z.boolean(), assigned: z.boolean(),
  /** Machine facts only (ids, provider states, reasons) — never PII. */
  details: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  resolution_code: z.string().max(40).nullable(), version: z.number().int(),
});
export type ExceptionRow = z.infer<typeof ExceptionRow>;

export const ExceptionQuery = z.strictObject({ status: z.enum(["OPEN", "RESOLVED", "ALL"]).default("OPEN") });
export const ExceptionList = z.strictObject({ exceptions: z.array(ExceptionRow).max(200), server_time: IsoInstant });
export type ExceptionList = z.infer<typeof ExceptionList>;

export const TimelineEvent = z.strictObject({
  at: IsoInstant, type: z.string().max(60), dimension: z.string().max(20), from: z.string().max(30).nullable(), to: z.string().max(30).nullable(),
  actor_kind: z.string().max(20),
});
/** What the customer reported (09 §5). The words are theirs: shown as text, only to roles that handle cases. */
export const CustomerReport = z.strictObject({
  id: Uuid, category: z.string().max(20), channel: z.string().max(20), status: z.string().max(20), created_at: IsoInstant,
  description: z.string().max(2_000).nullable(),
});
export type CustomerReport = z.infer<typeof CustomerReport>;
export const OrderTimeline = z.strictObject({
  order_id: Uuid, short_code: z.string().max(12), store_name: z.string().max(120), channel: z.string().max(20), livemode: z.boolean(),
  fulfillment_status: z.string(), payment_status: z.string(), pos_status: z.string(), refund_status: z.string(),
  total_cents: z.number().int(), captured_cents: z.number().int(), refunded_cents: z.number().int(),
  placed_at: IsoInstant, events: z.array(TimelineEvent).max(500), exceptions: z.array(ExceptionRow).max(50),
  reports: z.array(CustomerReport).max(50),
  /** Set when the restaurant's own courier account was used: its bill, not ours. */
  own_bill: OwnCourierBill.nullable(),
});
export type OrderTimeline = z.infer<typeof OrderTimeline>;

/** 09 §4 runbook actions available in M5. `reason` is audited; ≥ 10 characters as 09 §1 requires. */
export const ExceptionAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("assign"), expected_version: z.number().int().min(0) }),
  z.strictObject({ action: z.literal("requery_payment"), reason: z.string().trim().min(10).max(500) }),
  z.strictObject({ action: z.literal("mark_pos_confirmed"), expected_version: z.number().int().min(0), reason: z.string().trim().min(10).max(500) }),
  /** DLV-010: look the unanswered courier request up again, under the same delivery number. */
  z.strictObject({ action: z.literal("requery_delivery"), expected_version: z.number().int().min(0), reason: z.string().trim().min(10).max(500) }),
  /** DLV-010: ask for a new courier. Refused while an earlier request may still have worked. */
  z.strictObject({ action: z.literal("redispatch"), expected_version: z.number().int().min(0), reason: z.string().trim().min(10).max(500) }),
  z.strictObject({
    action: z.literal("resolve"), expected_version: z.number().int().min(0),
    code: z.enum(["PROVIDER_CONFIRMED", "CUSTOMER_CONTACTED", "MERCHANT_CONTACTED", "NO_ACTION_NEEDED", "DUPLICATE", "OTHER"]),
    note: z.string().trim().min(10).max(1000),
  }),
]);
export type ExceptionAction = z.infer<typeof ExceptionAction>;

export const RequeryResult = z.strictObject({
  provider_status: z.string().max(40), payment_status: z.string().max(30), applied: z.enum(["SETTLED", "REARMED", "NO_CHANGE"]),
});
export const ExceptionActionResult = z.strictObject({ exception: ExceptionRow, requery: RequeryResult.optional() });
export type ExceptionActionResult = z.infer<typeof ExceptionActionResult>;

/** POST /v1/admin/orders/{id}/reveal-pii (09 §12, ADM-014): one contact detail, once, with an audited reason. */
export const RevealPiiBody = z.strictObject({ field: z.enum(["PHONE", "EMAIL"]), reason: z.string().trim().min(10).max(500) });
export type RevealPiiBody = z.infer<typeof RevealPiiBody>;
export const RevealPiiResult = z.strictObject({ field: z.enum(["PHONE", "EMAIL"]), name: z.string().max(80).nullable(), value: z.string().max(254).nullable() });
export type RevealPiiResult = z.infer<typeof RevealPiiResult>;
