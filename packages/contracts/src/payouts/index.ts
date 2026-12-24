// Payouts of the restaurant's own Stripe account (specs/04 §11, 08 §8). Owner only. Never a bank name or number.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";

export const PayoutStatusWire = z.enum(["pending", "in_transit", "paid", "failed", "canceled"]);
export const PayoutRow = z.strictObject({
  id: Uuid, /** Negative: Stripe took money back from the bank account. */ amount_cents: z.number().int(),
  status: PayoutStatusWire, arrival_on: z.iso.date().nullable(), created_at: IsoInstant,
});
export type PayoutRow = z.infer<typeof PayoutRow>;
export const StorePayouts = z.strictObject({
  payouts: z.array(PayoutRow).max(30),
  /** The next one on its way. */
  next: PayoutRow.nullable(),
  /** Nothing has reached the bank yet: the first payout takes longer. */
  first_pending: z.boolean(),
});
export type StorePayouts = z.infer<typeof StorePayouts>;
