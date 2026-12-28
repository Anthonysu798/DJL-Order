// /admin/finance (09 §7): what DJL Order earned per day, and where Stripe and our books disagree. Integer cents, no customer data.
import { z } from "zod";
import { IsoInstant, StaffNote, Uuid } from "../auth/index.ts";

const Cents = z.number().int();
const Money = {
  orders: z.number().int().min(0),
  /** What customers paid, after refunds. The restaurants' money, not ours. */ sales_cents: Cents,
  /** Our fee as Stripe took it, with the tax and tips in it that we pass on. */ fee_cents: Cents, fee_returned_cents: Cents,
  /** Couriers on our own bill; a restaurant with its own account pays its own. */ couriers_cents: Cents,
  /** Credits customers used, which we owe the restaurants. */ credits_cents: Cents,
  /** fee - returned - couriers - credits. Before tax, tips and our own bills. */ left_cents: Cents,
};
export const FinanceDay = z.strictObject({ day: z.iso.date(), ...Money });
export type FinanceDay = z.infer<typeof FinanceDay>;
export const FinanceItem = z.strictObject({
  id: Uuid, day: z.iso.date(), kind: z.enum(["APP_FEE_MISMATCH", "MISSING_APP_FEE", "ORPHAN_STRIPE_CHARGE", "DELIVERY_COST_MISMATCH", "DELIVERY_CHARGE_WITHOUT_ORDER", "REFUND_UNMATCHED"]),
  order_id: Uuid.nullable(), order_code: z.string().max(12).nullable(), external_ref: z.string().max(200).nullable(), expected_cents: Cents.nullable(), actual_cents: Cents.nullable(), found_at: IsoInstant,
});
export type FinanceItem = z.infer<typeof FinanceItem>;
export const FinanceDays = z.enum(["7", "30", "90"]);
export type FinanceDays = z.infer<typeof FinanceDays>;
export const AdminFinance = z.strictObject({ days: z.array(FinanceDay).max(90), total: z.strictObject(Money), open: z.array(FinanceItem).max(100), open_count: z.number().int().min(0) });
export type AdminFinance = z.infer<typeof AdminFinance>;
/** With the amounts the person saw: if they changed meanwhile, the answer was to another question. */
export const FinanceResolution = z.strictObject({ expected_cents: Cents.nullable(), actual_cents: Cents.nullable(), code: z.enum(["TIMING", "PROVIDER_ERROR_CLAIMED", "WRITE_OFF", "MERCHANT_CREDIT"]), reason: StaffNote });
export type FinanceResolution = z.infer<typeof FinanceResolution>;
