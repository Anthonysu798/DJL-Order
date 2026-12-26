// Public surface of the growth module: invitations, stamps, the monthly budget, and the staff page for all of it (M11 §4.4, §4.5).
export type { GrowthDeps, GrowthJobDeps } from "./growthDeps.ts";
export { rememberOrder, type IdentityJobDeps } from "./identities.ts";
export { INVITE_CODE, joinReferral } from "./joinReferral.ts";
export { confirmFriendPhone, sendFriendPhoneCode, type FriendPhoneDeps, type PhoneLineAnswer } from "./friendPhone.ts";
export { readMyCredits, readMyInvite, readOffer, type MyGrowthDeps } from "./myGrowth.ts";
export { collectFinishedOrders } from "./collectOrders.ts";
export { payWhatIsDue } from "./payDue.ts";
export { undoEarned } from "./undoEarned.ts";
export { checkCredits, CREDIT_CHECKS, findCreditProblems, type CreditProblem } from "./checkCredits.ts";
export { getAdminGrowth } from "./growthPage.ts";
export { decideProposal, proposePaidOut, proposeTerms, type PaidOutInput } from "./moneyProposals.ts";
export { allowEarningAgain, decideReferral, prepareReferral } from "./reviewReferral.ts";
export { getReferralFunnel } from "./referralFunnel.ts";
