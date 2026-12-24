// Store lifecycle (specs/01 §4.8, specs/09 §2 LIVE checklist, specs/02 §10.8 Quebec).
import { assertTransition, defineMachine, refuseTransition } from "./machine.ts";

export type StoreStatus = "DRAFT" | "READY_FOR_REVIEW" | "LIVE" | "PAUSED" | "SUSPENDED" | "RETIRED";
export type StoreActor = "OWNER" | "MANAGER" | "SYSTEM" | "ADMIN";

export const STORE_MACHINE = defineMachine<StoreStatus>("store", {
  DRAFT: ["READY_FOR_REVIEW", "RETIRED"],
  READY_FOR_REVIEW: ["LIVE", "DRAFT", "RETIRED"], // DRAFT = reviewer "Request changes" (specs/09 §2)
  LIVE: ["PAUSED", "SUSPENDED", "RETIRED"],
  PAUSED: ["LIVE", "SUSPENDED", "RETIRED"],
  SUSPENDED: ["LIVE", "PAUSED", "RETIRED"], // PAUSED: a food-safety stop is lifted from a store that was paused before it
  RETIRED: [],
});

const WHO: Readonly<Partial<Record<`${StoreStatus}>${StoreStatus}`, readonly StoreActor[]>>> = {
  "DRAFT>READY_FOR_REVIEW": ["OWNER", "MANAGER"],
  "READY_FOR_REVIEW>LIVE": ["ADMIN"],
  "READY_FOR_REVIEW>DRAFT": ["ADMIN"],
  "LIVE>PAUSED": ["OWNER", "MANAGER", "SYSTEM", "ADMIN"],
  "PAUSED>LIVE": ["OWNER", "MANAGER", "SYSTEM", "ADMIN"],
  // The restaurant can stop itself for food safety (EC-243); only staff lift it.
  "LIVE>SUSPENDED": ["ADMIN", "OWNER", "MANAGER"],
  "PAUSED>SUSPENDED": ["ADMIN", "OWNER", "MANAGER"],
  "SUSPENDED>LIVE": ["ADMIN"],
  "SUSPENDED>PAUSED": ["ADMIN"],
};

/** Facts the LIVE checklist needs. Manual reviewer ticks (price spot-check, photos, test order) are booleans here. */
export interface LiveFacts {
  readonly agreementAcceptedByOwner: boolean;
  readonly cardPaymentsActive: boolean;
  readonly gstHstNumberValid: boolean;
  readonly unregisteredAllowed: boolean;
  readonly phoneVerified: boolean;
  readonly addressRooftop: boolean;
  readonly publishedMenuWithAvailableItem: boolean;
  readonly menuHasBlockingErrors: boolean;
  readonly hoursSet: boolean;
  readonly acceptsPickup: boolean;
  readonly acceptsDelivery: boolean;
  readonly pickupInstructionsPresent: boolean;
  readonly reviewerChecksPassed: boolean;
  readonly testOrderCompleted: boolean;
  readonly province: string;
  readonly orderSource: "DIRECT" | "POS";
  readonly posSrmCertified: boolean;
  readonly frenchNamesPresent: boolean;
  readonly hasRestrictedItems: boolean;
  /** A checked food licence that has not run out (EC-245). */
  readonly foodPermitValid: boolean;
  /** Its province, and its city, are open (09 §3.4, EC-242). */
  readonly placeOpen: boolean;
}

export type LiveBlocker =
  | "AGREEMENT" | "STRIPE_CARD_PAYMENTS" | "GST_HST_NUMBER" | "PHONE" | "ADDRESS_GEOCODE" | "MENU" | "HOURS"
  | "FULFILLMENT_MODE" | "PICKUP_INSTRUCTIONS" | "REVIEWER_CHECKS" | "TEST_ORDER" | "QUEBEC_POS" | "QUEBEC_FRENCH"
  | "RESTRICTED_ITEMS" | "FOOD_PERMIT" | "AREA_CLOSED";

export function liveBlockers(f: LiveFacts): LiveBlocker[] {
  const checks: Array<[boolean, LiveBlocker]> = [
    [f.agreementAcceptedByOwner, "AGREEMENT"],
    [f.cardPaymentsActive, "STRIPE_CARD_PAYMENTS"],
    [f.gstHstNumberValid || f.unregisteredAllowed, "GST_HST_NUMBER"],
    [f.phoneVerified, "PHONE"],
    [f.addressRooftop, "ADDRESS_GEOCODE"],
    [f.publishedMenuWithAvailableItem && !f.menuHasBlockingErrors, "MENU"],
    [f.hoursSet, "HOURS"],
    [f.acceptsPickup || f.acceptsDelivery, "FULFILLMENT_MODE"],
    [!f.acceptsPickup || f.pickupInstructionsPresent, "PICKUP_INSTRUCTIONS"],
    [f.reviewerChecksPassed, "REVIEWER_CHECKS"],
    [f.testOrderCompleted, "TEST_ORDER"],
    [f.province !== "QC" || (f.orderSource === "POS" && f.posSrmCertified), "QUEBEC_POS"], // POS-010
    [f.province !== "QC" || f.frenchNamesPresent, "QUEBEC_FRENCH"],
    [!f.hasRestrictedItems, "RESTRICTED_ITEMS"],
    [f.foodPermitValid, "FOOD_PERMIT"],
    [f.placeOpen, "AREA_CLOSED"],
  ];
  return checks.filter(([ok]) => !ok).map(([, blocker]) => blocker);
}

export interface StoreTransitionRequest {
  readonly from: StoreStatus;
  readonly to: StoreStatus;
  readonly actor: StoreActor;
  /** Required for → LIVE from review, and for leaving a suspension. */
  readonly liveFacts?: LiveFacts;
  /** Required for → RETIRED. */
  readonly openOrders?: number;
}

export function transitionStore(req: StoreTransitionRequest): StoreStatus {
  const { from, to, actor } = req;
  assertTransition(STORE_MACHINE, from, to);
  const allowed = to === "RETIRED" ? (["OWNER", "ADMIN"] as const) : WHO[`${from}>${to}`] ?? [];
  if (!allowed.includes(actor as never)) refuseTransition("store", from, to, `${actor} may not do this`);
  if (to === "RETIRED" && (req.openOrders ?? 1) > 0) refuseTransition("store", from, to, "store has open orders");
  if ((to === "LIVE" && from !== "PAUSED") || (from === "SUSPENDED" && to === "PAUSED")) { // a pause ends by itself, so it is checked here
    if (!req.liveFacts) refuseTransition("store", from, to, "LIVE checklist facts are required");
    const blockers = liveBlockers(req.liveFacts);
    if (blockers.length > 0) refuseTransition("store", from, to, `LIVE checklist not met: ${blockers.join(", ")}`);
  }
  return to;
}
