// DJL Order's fee per order (specs/09 §6, ADM-011). One person proposes, an ADMIN who isn't that person approves. There is no
// sales-channel field on purpose: the fee is the same everywhere (09 §6).
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";

export const FeePayer = z.enum(["CUSTOMER", "MERCHANT", "NONE"]);
export type FeePayer = z.infer<typeof FeePayer>;
const cents = z.number().int().min(0).max(500);
const terms = { payer: FeePayer, amount_cents: cents, effective_from: IsoInstant, effective_to: IsoInstant.nullable() };

export const FeePolicyRow = z.strictObject({ id: Uuid, store_id: Uuid.nullable(), store_name: z.string().max(120).nullable(), ...terms });
export type FeePolicyRow = z.infer<typeof FeePolicyRow>;
export const FeeProposalRow = z.strictObject({
  id: Uuid, store_id: Uuid.nullable(), store_name: z.string().max(120).nullable(), ...terms, reason: z.string().max(500),
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]), created_at: IsoInstant, by_me: z.boolean(),
  /** Costs someone more than today: restaurants must hear about it 14 days before it starts. */
  needs_notice: z.boolean(), notified_at: IsoInstant.nullable(), affected_stores: z.number().int(),
});
export type FeeProposalRow = z.infer<typeof FeeProposalRow>;
export const FeePolicies = z.strictObject({
  current: z.array(FeePolicyRow).max(500), proposals: z.array(FeeProposalRow).max(100), may_propose: z.boolean(), may_decide: z.boolean(),
});
export type FeePolicies = z.infer<typeof FeePolicies>;

export const FeeProposalBody = z.strictObject({
  store_id: Uuid.nullable(), payer: FeePayer, amount_cents: cents, effective_from: IsoInstant, effective_to: IsoInstant.nullable().default(null),
  reason: z.string().trim().min(10).max(500),
}).refine((b) => b.payer !== "NONE" || b.amount_cents === 0, { message: "no fee means 0", path: ["amount_cents"] })
  .refine((b) => b.payer === "NONE" || b.amount_cents > 0, { message: "an amount is needed", path: ["amount_cents"] })
  .refine((b) => !b.effective_to || b.effective_to > b.effective_from, { message: "ends before it starts", path: ["effective_to"] });
export type FeeProposalBody = z.infer<typeof FeeProposalBody>;
export const FeeDecision = z.strictObject({ action: z.enum(["notify", "approve", "reject"]), reason: z.string().trim().min(10).max(500) });
export type FeeDecision = z.infer<typeof FeeDecision>;
/** For the restaurant: what was announced to it, and nothing about who asked or why. */
export const StoreFeeNotice = z.strictObject({ change: z.strictObject(terms).nullable() });
export type StoreFeeNotice = z.infer<typeof StoreFeeNotice>;
