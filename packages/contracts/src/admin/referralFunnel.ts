// How invitations move from the link to the credit (specs/09 §6.2). Counts and amounts for one period, read from the
// tables as they are. No person, no order and no id is in here: an inviter is a place in a list, never a name.
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";

const n = z.number().int().min(0);
/** A share in hundredths of a percent: 10000 is all of them. */
const Bps = z.number().int().min(0).max(10_000);

export const FUNNEL_DAYS = ["7", "30", "90"] as const;
export const ReferralFunnelQuery = z.strictObject({ days: z.enum(FUNNEL_DAYS).default("30") });
export type ReferralFunnelQuery = z.infer<typeof ReferralFunnelQuery>;

/** Joined with a link, first order counted, the week after it over, both paid. Each step is part of the one before. */
export const FUNNEL_STEPS = ["JOINED", "ORDER_COUNTED", "EARNED", "PAID"] as const;
export const FunnelStepKey = z.enum(FUNNEL_STEPS);
export type FunnelStepKey = z.infer<typeof FunnelStepKey>;

export const FunnelStep = z.strictObject({
  step: FunnelStepKey, count: n,
  /** Of the step before. Null for the first step and when the step before is empty. */
  rate_bps: Bps.nullable(),
  /** Of the step before: still on their way here, and ended before they got here. `count + waiting + ended` is the step before. */
  waiting: n, ended: n,
});
export type FunnelStep = z.infer<typeof FunnelStep>;

/** Why an invitation ended without a credit. The rules of 01 and M11 §4.4, a refund, a person, or the account went away. */
export const FUNNEL_REASONS = [
  "PHONE_NOT_CONFIRMED", "FOOD_TOO_LITTLE", "NOT_FIRST_ORDER", "SAME_PERSON", "SEEN_BEFORE", "OWN_RESTAURANT", "LIMIT", "EARNING_STOPPED",
  "REFUNDED", "ACCOUNT_ENDED", "ACCOUNT_DELETED", "STAFF", "OTHER",
] as const;
export const FunnelReason = z.enum(FUNNEL_REASONS);
export type FunnelReason = z.infer<typeof FunnelReason>;

/** Below this many inviters `top` is empty: a place among so few is a person, and the invitations to check on the same page show masked emails. */
export const FUNNEL_INVITERS_MIN = 5;
/** One inviter, known only by their place in the list. */
export const FunnelInviter = z.strictObject({ rank: z.number().int().min(1).max(5), joined: n, counted: n, paid: n, refused: n, share_bps: Bps });
export type FunnelInviter = z.infer<typeof FunnelInviter>;

export const ReferralFunnel = z.strictObject({
  days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
  /** Invitations used in this time, however far they have got since. */
  from: IsoInstant, to: IsoInstant,
  steps: z.array(FunnelStep).length(FUNNEL_STEPS.length),
  /** Of all who still wait after their first order: no room in this month's budget, so they wait for the next one. */
  waiting_for_budget: n,
  refused: z.array(z.strictObject({ reason: FunnelReason, count: n })).max(FUNNEL_REASONS.length),
  /** Paid, and taken back because the order was refunded or disputed afterwards. */
  undone: n,
  /** Cents, for both people together. `earned`: the week is over. `waiting`: of that, not paid and not refused yet. `paid` and `taken_back` are what the books say. */
  money: z.strictObject({ earned_cents: n, waiting_cents: n, paid_cents: n, taken_back_cents: n }),
  inviters: z.strictObject({
    total: n,
    /** How many inviters brought one friend, two to four, five or more. */
    one: n, few: n, many: n,
    /** Most friends first. Empty below FUNNEL_INVITERS_MIN inviters. */
    top: z.array(FunnelInviter).max(5),
  }),
});
export type ReferralFunnel = z.infer<typeof ReferralFunnel>;
