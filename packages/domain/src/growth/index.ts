// Public surface of the growth module: invitations, stamps and the monthly budget (M11 §4.4, §4.5).
export {
  holdEnds, JOIN_WINDOW_MS, joinRefusal, judgeReferral, MANY_AT_ONE_STORE, provenHandover,
  type HandoverProof, type JoinFacts, type JoinRefusal, type ReferralFacts, type ReferralFlag, type ReferralRefusal, type ReferralVerdict,
} from "./referralRules.ts";
export { BUDGET_ZONE, budgetMonth } from "./budgetMonth.ts";
