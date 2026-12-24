// Who earns the $5 for an invitation (M11 §4.4). Facts in, answer out: refused with one reason, or allowed with the things a
// person should look at. Refusing is for what is certain, flagging for what has an honest explanation, like a family.
import { MINUTE_MS } from "../clock/index.ts";

const DAY_MS = 24 * 60 * MINUTE_MS;
/** An invitation is for new people: it can be used on the day the account is made (EC-255). */
export const JOIN_WINDOW_MS = DAY_MS;
/** This many invited first orders at one restaurant in 30 days are looked at. */
export const MANY_AT_ONE_STORE = 3;

export type JoinRefusal = "UNKNOWN_LINK" | "YOURSELF" | "ALREADY_CUSTOMER" | "PAUSED";
export interface JoinFacts {
  /** Null when no active person has this link. */
  readonly inviterId: string | null;
  readonly inviterMayEarn: boolean;
  readonly friendId: string;
  readonly friendSince: Date;
  readonly friendHasOrdered: boolean;
  readonly now: Date;
}

export function joinRefusal(f: JoinFacts): JoinRefusal | null {
  if (f.inviterId === null) return "UNKNOWN_LINK";
  if (f.inviterId === f.friendId) return "YOURSELF";
  if (f.friendHasOrdered || f.now.getTime() - f.friendSince.getTime() > JOIN_WINDOW_MS) return "ALREADY_CUSTOMER";
  return f.inviterMayEarn ? null : "PAUSED";
}

export type ReferralRefusal =
  | "PHONE_NOT_CONFIRMED" | "FOOD_TOO_LITTLE" | "NOT_FIRST_ORDER" | "SAME_PERSON" | "SEEN_BEFORE" | "OWN_RESTAURANT" | "LIMIT" | "EARNING_STOPPED";
export type ReferralFlag = "HANDED_OVER_WITHOUT_CODE" | "CLOSED_BY_ITSELF" | "SAME_ADDRESS" | "MANY_AT_ONE_STORE" | "PHONE_TYPE_UNKNOWN" | "CARD_NOT_COMPARED";

/** How the food reached the customer, as far as we can prove it. */
export type HandoverProof = "CODE" | "DELIVERED" | "WITHOUT_CODE" | "BY_ITSELF";

export interface ReferralFacts {
  readonly phoneConfirmed: boolean;
  readonly foodCents: bigint;
  readonly minFoodCents: bigint;
  readonly firstOrder: boolean;
  /** Phone, email or card: the inviter's own, or somebody's who was here before (EC-255, EC-256). */
  readonly identityOf: "NEW" | "INVITER" | "SOMEBODY";
  /** The inviter or the friend works at the restaurant of this order. */
  readonly worksThere: boolean;
  readonly eitherStopped: boolean;
  readonly paidThisMonth: number; readonly perMonthMax: number;
  readonly paidEver: number; readonly lifetimeMax: number;
  readonly proof: HandoverProof;
  readonly sameAddress: boolean;
  readonly othersAtStore: number;
  readonly cardCompared: boolean;
}

export type ReferralVerdict = { readonly ok: false; readonly reason: ReferralRefusal } | { readonly ok: true; readonly flags: readonly ReferralFlag[] };

function refusalOf(f: ReferralFacts): ReferralRefusal | null {
  if (!f.phoneConfirmed) return "PHONE_NOT_CONFIRMED";
  if (!f.firstOrder) return "NOT_FIRST_ORDER";
  if (f.identityOf !== "NEW") return f.identityOf === "INVITER" ? "SAME_PERSON" : "SEEN_BEFORE";
  if (f.worksThere) return "OWN_RESTAURANT";
  if (f.eitherStopped) return "EARNING_STOPPED";
  if (f.foodCents < f.minFoodCents) return "FOOD_TOO_LITTLE";
  return f.paidThisMonth >= f.perMonthMax || f.paidEver >= f.lifetimeMax ? "LIMIT" : null;
}

export function judgeReferral(f: ReferralFacts): ReferralVerdict {
  const reason = refusalOf(f);
  if (reason) return { ok: false, reason };
  const flags: ReferralFlag[] = [];
  if (f.proof === "WITHOUT_CODE") flags.push("HANDED_OVER_WITHOUT_CODE");
  if (f.proof === "BY_ITSELF") flags.push("CLOSED_BY_ITSELF");
  if (f.sameAddress) flags.push("SAME_ADDRESS");
  if (f.othersAtStore >= MANY_AT_ONE_STORE - 1) flags.push("MANY_AT_ONE_STORE");
  if (!f.cardCompared) flags.push("CARD_NOT_COMPARED");
  return { ok: true, flags };
}

/** An order nobody can prove was handed over never earns a stamp; for an invitation a person looks at it instead. */
export const provenHandover = (p: HandoverProof): boolean => p === "CODE" || p === "DELIVERED";

export const holdEnds = (completedAt: Date, holdDays: number): Date => new Date(completedAt.getTime() + holdDays * DAY_MS);
