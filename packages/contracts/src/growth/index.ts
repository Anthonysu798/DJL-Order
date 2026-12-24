// Credits, invitations and rewards (M11 §4.3 to §4.5, 09 §6.1). Before sign-in only the offer itself is readable.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { LocaleCode } from "../locale/index.ts";

const Cents = z.number().int().min(0);

/** The offer in force. `paused`: no new invitations right now (switched off, or this month's money is used up). */
export const GrowthOffer = z.strictObject({
  invitations: z.enum(["OPEN", "PAUSED"]),
  each_cents: Cents, min_food_cents: Cents, hold_days: z.number().int(), friends_per_month: z.number().int(),
  reward_cents: Cents, reward_orders: z.number().int(), reward_min_food_cents: Cents,
  /** Using a credit. */
  use_min_food_cents: Cents, use_max_cents: Cents,
});
export type GrowthOffer = z.infer<typeof GrowthOffer>;

export const CreditLine = z.strictObject({
  kind: z.enum(["INVITED", "WAS_INVITED", "REWARD", "GIVEN", "USED", "HELD", "RETURNED", "ENDED"]),
  /** Signed: what it changed. */
  cents: z.number().int(), at: IsoInstant,
});
export const MyCredits = z.strictObject({
  available_cents: Cents,
  /** Set aside for an order that isn't charged yet. */
  held_cents: Cents,
  /** Used before the order that earned it was refunded: the next credits cover this first. Never asked for as money. */
  to_cover_cents: Cents,
  lines: z.array(CreditLine).max(50),
  stamps: z.strictObject({ counted: z.number().int().min(0), waiting: z.number().int().min(0), needed: z.number().int(), reward_cents: Cents, min_food_cents: Cents }),
  /** Earned, and paid when the next month starts. */
  waiting_rewards_cents: Cents,
  earning_stopped: z.boolean(),
  offer: GrowthOffer,
});
export type MyCredits = z.infer<typeof MyCredits>;

export const InviteStep = z.enum(["JOINED", "ORDERED", "CHECKING", "NEXT_MONTH", "PAID", "NOT_COUNTED"]);
export type InviteStep = z.infer<typeof InviteStep>;
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Days without a time, and no reason: an invitation must not tell on the person who used it. */
export const MyInvite = z.strictObject({
  /** Null: no finished order yet. */
  link: z.string().max(200).nullable(),
  friends: z.array(z.strictObject({ step: InviteStep, joined_on: Day, pays_after: Day.nullable() })).max(100),
  /** The invitation this person used, if any. */
  used: z.strictObject({ step: InviteStep, phone_confirmed: z.boolean(), pays_after: Day.nullable() }).nullable(),
  earning_stopped: z.boolean(),
  offer: GrowthOffer,
});
export type MyInvite = z.infer<typeof MyInvite>;

export const InviteCode = z.string().regex(/^[A-HJ-NP-Z2-9]{8}$/);
export const JoinInviteBody = z.strictObject({ code: InviteCode });
export const JoinInviteResult = z.strictObject({ joined: z.boolean() });
const Phone = z.string().regex(/^\+[1-9]\d{6,14}$/);
export const FriendPhoneBody = z.strictObject({ phone_e164: Phone, locale: LocaleCode });
export const FriendPhoneSent = z.strictObject({ challenge_id: Uuid, expires_at: IsoInstant });
export const ConfirmFriendPhoneBody = z.strictObject({ challenge_id: Uuid, phone_e164: Phone, code: z.string().regex(/^\d{6}$/) });

// ── Staff console ──
export const GrowthTerms = z.strictObject({
  monthly_budget_cents: z.number().int().min(0).max(10_000_000), referral_each_cents: z.number().int().min(0).max(500), referral_min_food_cents: z.number().int().min(1_000).max(100_000),
  hold_days: z.number().int().min(7).max(60), per_month_max: z.number().int().min(0).max(100), lifetime_max: z.number().int().min(0).max(1_000), review_every_referral: z.boolean(),
  reward_cents: z.number().int().min(0).max(500), reward_orders: z.number().int().min(2).max(100), reward_min_food_cents: z.number().int().min(1_000).max(100_000),
  /** A number whose kind can't be found out: shown to staff, or refused. */
  unknown_phone: z.enum(["FLAG", "REFUSE"]),
});
export type GrowthTerms = z.infer<typeof GrowthTerms>;
const Reason = z.string().trim().min(3).max(200);
export const SetGrowthTermsBody = z.strictObject({ terms: GrowthTerms, expected_id: Uuid, reason: Reason });

export const ReferralFlagWire = z.enum(["HANDED_OVER_WITHOUT_CODE", "CLOSED_BY_ITSELF", "SAME_ADDRESS", "MANY_AT_ONE_STORE", "PHONE_TYPE_UNKNOWN", "CARD_NOT_COMPARED"]);
export const ReferralReview = z.strictObject({
  referral_id: Uuid, version: z.number().int(),
  inviter: z.strictObject({ email_masked: z.string().nullable(), since: IsoInstant, orders: z.number().int(), paid_friends: z.number().int() }),
  friend: z.strictObject({ email_masked: z.string().nullable(), since: IsoInstant, orders: z.number().int() }),
  order: z.strictObject({ order_id: Uuid, short_code: z.string(), store_name: z.string(), food_cents: Cents, completed_at: IsoInstant }),
  flags: z.array(ReferralFlagWire).max(10),
  /** What approving pays: the offer they joined under, not today's. */
  each_cents: Cents, both_cents: Cents,
  /** What SUPPORT found, for the person who decides. */
  note: z.string().max(200).nullable(), joined_at: IsoInstant, waiting_since: IsoInstant,
});
export const StoreCreditRow = z.strictObject({ store_id: Uuid, store_name: z.string(), owed_cents: z.number().int(), last_paid_at: IsoInstant.nullable(), left: z.boolean() });
export const StoppedPerson = z.strictObject({ user_id: Uuid, email_masked: z.string().nullable(), stopped_at: IsoInstant.nullable(),
  /** Credits used before the order that earned them was refunded. */
  owes_cents: Cents });
const Asked = { proposal_id: Uuid, reason: z.string().max(200), proposed_at: IsoInstant, by_me: z.boolean() };
/** Money changes that wait for a second person. */
export const GrowthProposal = z.discriminatedUnion("kind", [
  z.strictObject({ ...Asked, kind: z.literal("TERMS"), terms: GrowthTerms }),
  z.strictObject({ ...Asked, kind: z.literal("PAID_OUT"), store_name: z.string(), amount_cents: Cents, reference: z.string() }),
]);
export type GrowthProposal = z.infer<typeof GrowthProposal>;
export const AdminGrowth = z.strictObject({
  terms: GrowthTerms.extend({ id: Uuid, since: IsoInstant }),
  month: z.strictObject({ month: z.string().regex(/^\d{4}-\d{2}$/), limit_cents: Cents, used_cents: Cents, waiting_cents: Cents }),
  earning_on: z.boolean(), spending_on: z.boolean(),
  /** What people could spend today, and what is set aside for orders on their way. */
  outstanding_cents: Cents, held_cents: Cents,
  reviews: z.array(ReferralReview).max(100),
  /** Some of these numbers' kind couldn't be checked: said once, not on each. */
  phone_lines_unchecked: z.boolean(),
  proposals: z.array(GrowthProposal).max(200), stores: z.array(StoreCreditRow).max(200), stopped: z.array(StoppedPerson).max(100),
  /** May ask for, and be the second person for, a new offer or an e-Transfer. */
  may_ask: z.boolean(), may_decide_invitations: z.boolean(),
});
export type AdminGrowth = z.infer<typeof AdminGrowth>;
export const DecideReferralBody = z.strictObject({ approve: z.boolean(), expected_version: z.number().int(), note: Reason });
export const PrepareReferralBody = z.strictObject({ expected_version: z.number().int(), note: Reason });
export const InteracReference = z.string().regex(/^[A-Z0-9]{6,40}$/);
/** The restaurant can read the note, and gets the reference by email. */
export const StorePaidOutBody = z.strictObject({ amount_cents: z.number().int().min(1).max(10_000_000), reference: InteracReference, note: Reason });
export const DecideProposalBody = z.strictObject({ approve: z.boolean(), note: Reason });
export const AllowEarningBody = z.strictObject({ note: Reason });
export type FriendPhoneSent = z.infer<typeof FriendPhoneSent>;
export type ReferralReview = z.infer<typeof ReferralReview>;
export type StoreCreditRow = z.infer<typeof StoreCreditRow>;
export type StoppedPerson = z.infer<typeof StoppedPerson>;
