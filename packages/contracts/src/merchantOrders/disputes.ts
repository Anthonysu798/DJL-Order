// A charge the customer's bank is questioning (04 §8, 08 §8): the restaurant's list, and the record of the order it can
// print and send to the bank. No address, phone, email or messages: only what proves the sale.
import { z } from "zod";
import { OrderReceipt } from "../account/index.ts";
import { IsoInstant, Uuid } from "../auth/index.ts";

export const DisputeStatus = z.enum(["NEEDS_RESPONSE", "UNDER_REVIEW", "WON", "LOST", "CLOSED"]);
export type DisputeStatus = z.infer<typeof DisputeStatus>;
export const DisputeReason = z.enum(["FRAUDULENT", "NOT_RECEIVED", "NOT_AS_DESCRIBED", "DUPLICATE", "REFUND_MISSING", "UNRECOGNIZED", "OTHER"]);
export type DisputeReason = z.infer<typeof DisputeReason>;

export const StoreDispute = z.strictObject({
  order_id: Uuid, short_code: z.string().max(12), amount_cents: z.number().int().min(0), status: DisputeStatus, reason: DisputeReason,
  opened_at: IsoInstant, respond_by: IsoInstant.nullable(),
});
export type StoreDispute = z.infer<typeof StoreDispute>;
export const StoreDisputes = z.strictObject({ disputes: z.array(StoreDispute).max(100) });
export type StoreDisputes = z.infer<typeof StoreDisputes>;

/** What happened to the order, in order. PICKED_UP and DELIVERED_CODE: the customer gave the code only they had. */
export const RecordStep = z.enum(["PLACED", "ACCEPTED", "CHARGED", "READY", "PICKED_UP", "HANDED_OVER", "ON_THE_WAY", "DELIVERED", "DELIVERED_CODE", "CANCELED", "REFUNDED", "CLOSED"]);
export type RecordStep = z.infer<typeof RecordStep>;

export const DisputeRecord = z.strictObject({
  dispute: StoreDispute, receipt: OrderReceipt, customer_name: z.string().max(80),
  /** Emails and texts about this order that reached the customer's address or phone. */
  updates_sent: z.number().int().min(0),
  steps: z.array(z.strictObject({ step: RecordStep, at: IsoInstant })).max(100),
});
export type DisputeRecord = z.infer<typeof DisputeRecord>;
