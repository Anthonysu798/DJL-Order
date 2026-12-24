// Onboarding progress (08 §3) and LIVE blockers (01 §4.8, 09 §2) from loaded facts. No I/O here.
// Interpretations (reported for the decision log):
// - Step 6 (Stripe) is PENDING_M3 until card payments are active; it never blocks submit-for-review.
// - DRAFT → READY_FOR_REVIEW needs no LIVE facts in the store machine; submit requires steps 2–5, 7, 8 saved, and the
//   LIVE blockers are reported for the owner and the reviewer, not enforced at submit.
// - A reviewer who confirmed the address on a map counts as ROOFTOP: the postal-code geocoder alone never does.
import {
  ONBOARDING_STEPS, type LiveBlockerWire, type OnboardingNotice, type OnboardingStatus, type OnboardingStepKey,
} from "@maple/contracts";
import { liveBlockers, type LiveFacts } from "@maple/domain";
import type { MerchantFacts, StoreFacts } from "./facts.ts";

/** Manual ticks a reviewer must give before → LIVE (09 §2 #6, #8, #9). ADDRESS is only needed without a rooftop geocode. */
export const REQUIRED_REVIEW_CHECKS = ["PRICES", "PHOTOS", "ZONES"] as const;

type StepStatus = OnboardingStatus["steps"][number]["status"];

/** Steps that must be DONE before Submit for review (payments is M3; submit is the action itself). */
export const REQUIRED_FOR_SUBMIT: readonly OnboardingStepKey[] = ["business", "store", "hours", "menu", "fulfillment", "agreement"];
export const FULFILLMENT_STEP = 7;
const GST_HST = /^\d{9}RT\d{4}$/;

function stepStatuses(m: MerchantFacts | null, s: StoreFacts | null): Record<OnboardingStepKey, StepStatus> {
  const done = (ok: boolean): StepStatus => (ok ? "DONE" : "TODO");
  return {
    account: "DONE",
    business: done(m !== null),
    store: done(s !== null),
    hours: done(s?.hoursSet ?? false),
    menu: done(s?.menuPublished ?? false),
    payments: m?.cardPaymentsActive ? "DONE" : "PENDING_M3",
    fulfillment: done(s?.savedSteps.includes(FULFILLMENT_STEP) ?? false),
    agreement: done((m?.agreementCurrent ?? false) && (s?.feePolicySet ?? false)),
    submit: done(s !== null && s.status !== "DRAFT"),
  };
}

export function liveFactsOf(m: MerchantFacts, s: StoreFacts): LiveFacts {
  return {
    agreementAcceptedByOwner: m.agreementCurrent && m.agreementByOwner,
    cardPaymentsActive: m.cardPaymentsActive,
    gstHstNumberValid: m.gstHstNumber !== null && GST_HST.test(m.gstHstNumber),
    unregisteredAllowed: s.unregisteredAllowed,
    phoneVerified: s.phoneVerified,
    addressRooftop: s.geocodeRooftop || s.reviewChecks.includes("ADDRESS"),
    publishedMenuWithAvailableItem: s.menuPublished && s.hasAvailableItem,
    menuHasBlockingErrors: false, // publish refuses menus with blocking errors (02 §7)
    hoursSet: s.hoursSet,
    acceptsPickup: s.acceptsPickup,
    acceptsDelivery: s.acceptsDelivery,
    pickupInstructionsPresent: s.pickupInstructionsPresent,
    reviewerChecksPassed: REQUIRED_REVIEW_CHECKS.every((k) => s.reviewChecks.includes(k)),
    testOrderCompleted: s.practiceOrderDone,
    province: s.province,
    orderSource: s.orderSource,
    posSrmCertified: s.posSrmCertified,
    frenchNamesPresent: s.frenchNamesPresent,
    hasRestrictedItems: s.hasRestrictedItems,
    foodPermitValid: s.foodPermitValid,
    placeOpen: s.placeOpen,
  };
}

function noticesOf(m: MerchantFacts | null, s: StoreFacts | null): OnboardingNotice[] {
  const out: OnboardingNotice[] = [];
  if (m && m.gstHstNumber === null) out.push("GST_HST_MISSING");
  if (m && s?.province === "QC" && m.qstNumber === null) out.push("QST_MISSING");
  if (s?.province === "QC") out.push("QUEBEC_POS_REQUIRED");
  if (m && !m.cardPaymentsActive) out.push("STRIPE_PENDING_M3");
  if (s?.mapleCouriersOff) out.push("MAPLE_COURIERS_OFF");
  if (s && !s.phoneVerified) out.push("PHONE_VERIFICATION_PENDING");
  return out;
}

export function buildStatus(m: MerchantFacts | null, s: StoreFacts | null): OnboardingStatus {
  const statuses = stepStatuses(m, s);
  const steps = ONBOARDING_STEPS.map((key, i) => ({ step: i + 1, key, status: statuses[key] }));
  const done = steps.filter((x) => x.status === "DONE").length;
  const next = ONBOARDING_STEPS.find((key) => statuses[key] === "TODO") ?? null;
  const blockers: LiveBlockerWire[] = m && s ? liveBlockers(liveFactsOf(m, s)) : [];
  return {
    merchant_id: m?.id ?? null, store_id: s?.id ?? null, store_status: s?.status ?? null, store_version: s?.version ?? null,
    steps, completion_percent: Math.floor((done * 100) / steps.length), next_step: next, blockers, notices: noticesOf(m, s),
    review: s?.status === "DRAFT" && s.reviewNote ? { note: s.reviewNote, reapply_after: s.reapplyAfter?.toISOString() ?? null } : null,
  };
}

export function missingForSubmit(status: OnboardingStatus): OnboardingStepKey[] {
  return status.steps.filter((x) => REQUIRED_FOR_SUBMIT.includes(x.key) && x.status !== "DONE").map((x) => x.key);
}
