import { describe, expect, it } from "vitest";
import { liveBlockers, transitionStore, type LiveFacts } from "./store.ts";

const ready: LiveFacts = {
  agreementAcceptedByOwner: true, cardPaymentsActive: true, gstHstNumberValid: true, unregisteredAllowed: false,
  phoneVerified: true, addressRooftop: true, publishedMenuWithAvailableItem: true, menuHasBlockingErrors: false,
  hoursSet: true, acceptsPickup: true, acceptsDelivery: false, pickupInstructionsPresent: true,
  reviewerChecksPassed: true, testOrderCompleted: true, province: "ON", orderSource: "DIRECT", posSrmCertified: false,
  frenchNamesPresent: false, hasRestrictedItems: false, foodPermitValid: true, placeOpen: true,
};

describe("store lifecycle (specs/01 §4.8, specs/09 §2)", () => {
  it("only an admin approves LIVE, and only with every checklist item green", () => {
    expect(transitionStore({ from: "READY_FOR_REVIEW", to: "LIVE", actor: "ADMIN", liveFacts: ready })).toBe("LIVE");
    expect(() => transitionStore({ from: "READY_FOR_REVIEW", to: "LIVE", actor: "OWNER", liveFacts: ready })).toThrow(/OWNER may not/);
    expect(() => transitionStore({ from: "READY_FOR_REVIEW", to: "LIVE", actor: "ADMIN" })).toThrow(/facts are required/);
    expect(() => transitionStore({ from: "READY_FOR_REVIEW", to: "LIVE", actor: "ADMIN", liveFacts: { ...ready, cardPaymentsActive: false } }))
      .toThrow(/STRIPE_CARD_PAYMENTS/);
  });

  it("EC-105: POS-010: a Quebec store needs an SRM-certified POS and French names", () => {
    expect(liveBlockers({ ...ready, province: "QC" })).toEqual(["QUEBEC_POS", "QUEBEC_FRENCH"]);
    expect(liveBlockers({ ...ready, province: "QC", orderSource: "POS", posSrmCertified: true, frenchNamesPresent: true })).toEqual([]);
  });

  it("EC-046: no GST/HST number blocks LIVE unless the admin capability allows it", () => {
    expect(liveBlockers({ ...ready, gstHstNumberValid: false })).toEqual(["GST_HST_NUMBER"]);
    expect(liveBlockers({ ...ready, gstHstNumberValid: false, unregisteredAllowed: true })).toEqual([]);
  });

  it("S5, EC-242: no checked food licence or a closed place blocks LIVE", () => {
    expect(liveBlockers({ ...ready, foodPermitValid: false })).toEqual(["FOOD_PERMIT"]);
    expect(liveBlockers({ ...ready, placeOpen: false })).toEqual(["AREA_CLOSED"]);
  });

  it("pause/resume by the merchant; the restaurant can stop itself, only an admin lifts it (EC-243)", () => {
    expect(transitionStore({ from: "LIVE", to: "PAUSED", actor: "MANAGER" })).toBe("PAUSED");
    expect(transitionStore({ from: "PAUSED", to: "LIVE", actor: "SYSTEM" })).toBe("LIVE"); // paused_until passed
    expect(transitionStore({ from: "LIVE", to: "SUSPENDED", actor: "MANAGER" })).toBe("SUSPENDED");
    expect(() => transitionStore({ from: "LIVE", to: "SUSPENDED", actor: "SYSTEM" })).toThrow(/SYSTEM may not/);
    expect(() => transitionStore({ from: "SUSPENDED", to: "LIVE", actor: "OWNER", liveFacts: ready })).toThrow(/OWNER may not/);
    expect(transitionStore({ from: "SUSPENDED", to: "PAUSED", actor: "ADMIN", liveFacts: ready })).toBe("PAUSED");
    expect(() => transitionStore({ from: "SUSPENDED", to: "PAUSED", actor: "ADMIN" })).toThrow(/facts are required/);
    expect(() => transitionStore({ from: "SUSPENDED", to: "PAUSED", actor: "MANAGER", liveFacts: ready })).toThrow(/MANAGER may not/);
  });

  it("retire only with no open orders", () => {
    expect(() => transitionStore({ from: "LIVE", to: "RETIRED", actor: "OWNER", openOrders: 2 })).toThrow(/open orders/);
    expect(() => transitionStore({ from: "LIVE", to: "RETIRED", actor: "OWNER" })).toThrow(/open orders/); // unknown = unsafe
    expect(transitionStore({ from: "LIVE", to: "RETIRED", actor: "OWNER", openOrders: 0 })).toBe("RETIRED");
    expect(() => transitionStore({ from: "RETIRED", to: "DRAFT", actor: "ADMIN" })).toThrow(/not allowed/);
  });
});
