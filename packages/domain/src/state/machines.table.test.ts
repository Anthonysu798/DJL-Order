// Every (from, to) pair of every machine is checked against the spec, transcribed here by hand from specs/01 §4
// (and 04/05 where 01 points). Implementation tables and these lists are written separately on purpose.
import { describe, expect, it } from "vitest";
import { CART_MACHINE } from "./cart.ts";
import { CHECKOUT_MACHINE } from "./checkout.ts";
import { DELIVERY_MACHINE } from "./delivery.ts";
import { canTransition, type Machine } from "./machine.ts";
import { PAYMENT_MACHINE } from "./payment.ts";
import { POS_MACHINE } from "./pos.ts";
import { REFUND_DIMENSION_MACHINE, REFUND_MACHINE } from "./refund.ts";
import { STORE_MACHINE } from "./store.ts";

const SPEC: Record<string, { machine: Machine<string>; allowed: string }> = {
  "§4.2 payment": {
    machine: PAYMENT_MACHINE,
    allowed: "AUTHORIZED>CAPTURE_PENDING AUTHORIZED>VOID_PENDING AUTHORIZED>UNKNOWN CAPTURE_PENDING>CAPTURED CAPTURE_PENDING>CAPTURE_FAILED CAPTURE_PENDING>UNKNOWN VOID_PENDING>VOIDED VOID_PENDING>UNKNOWN",
  },
  "§4.3 order refund dimension": {
    machine: REFUND_DIMENSION_MACHINE,
    allowed: "NONE>PENDING PENDING>NONE PENDING>PARTIAL PENDING>FULL PARTIAL>PENDING",
  },
  "04 §7 refund row": {
    machine: REFUND_MACHINE,
    allowed: "REQUESTED>APPROVED REQUESTED>REJECTED APPROVED>SUBMITTED SUBMITTED>SUCCEEDED SUBMITTED>FAILED SUBMITTED>UNKNOWN UNKNOWN>SUCCEEDED UNKNOWN>FAILED",
  },
  "§4.4 POS": {
    machine: POS_MACHINE,
    allowed: "PENDING>SUBMITTED PENDING>UNKNOWN PENDING>FAILED SUBMITTED>CONFIRMED SUBMITTED>FAILED CONFIRMED>FAILED UNKNOWN>SUBMITTED UNKNOWN>FAILED",
  },
  "§4.5 delivery": {
    machine: DELIVERY_MACHINE,
    allowed: [
      "REQUESTED>ASSIGNED REQUESTED>AT_PICKUP REQUESTED>PICKED_UP REQUESTED>AT_DROPOFF REQUESTED>DELIVERED",
      "ASSIGNED>AT_PICKUP ASSIGNED>PICKED_UP ASSIGNED>AT_DROPOFF ASSIGNED>DELIVERED",
      "AT_PICKUP>PICKED_UP AT_PICKUP>AT_DROPOFF AT_PICKUP>DELIVERED",
      "PICKED_UP>AT_DROPOFF PICKED_UP>DELIVERED PICKED_UP>RETURNED AT_DROPOFF>DELIVERED AT_DROPOFF>RETURNED",
      ...["REQUESTED", "ASSIGNED", "AT_PICKUP", "PICKED_UP", "AT_DROPOFF"].map((s) => `${s}>CANCELED ${s}>FAILED ${s}>UNKNOWN`),
      ...["REQUESTED", "ASSIGNED", "AT_PICKUP", "PICKED_UP", "AT_DROPOFF", "DELIVERED", "CANCELED", "FAILED", "RETURNED"].map((s) => `UNKNOWN>${s}`),
    ].join(" "),
  },
  "§4.6 cart": {
    machine: CART_MACHINE,
    allowed: "OPEN>LOCKED LOCKED>OPEN LOCKED>CONVERTED OPEN>ABANDONED OPEN>EXPIRED",
  },
  "§4.7 checkout": {
    machine: CHECKOUT_MACHINE,
    allowed: "OPEN>AWAITING_PAYMENT AWAITING_PAYMENT>COMPLETED OPEN>EXPIRED OPEN>ABANDONED OPEN>SUPERSEDED AWAITING_PAYMENT>EXPIRED AWAITING_PAYMENT>ABANDONED AWAITING_PAYMENT>SUPERSEDED",
  },
  "§4.8 store": {
    machine: STORE_MACHINE,
    allowed: "DRAFT>READY_FOR_REVIEW READY_FOR_REVIEW>LIVE READY_FOR_REVIEW>DRAFT LIVE>PAUSED PAUSED>LIVE LIVE>SUSPENDED PAUSED>SUSPENDED SUSPENDED>LIVE SUSPENDED>PAUSED DRAFT>RETIRED READY_FOR_REVIEW>RETIRED LIVE>RETIRED PAUSED>RETIRED SUSPENDED>RETIRED",
  },
};

describe.each(Object.entries(SPEC))("%s: every pair allowed or rejected exactly as specified", (_name, { machine, allowed }) => {
  const expected = new Set(allowed.split(" "));
  const pairs = machine.states.flatMap((from) => machine.states.map((to) => [from, to] as const));

  it(`covers all ${machine.states.length}² pairs`, () => {
    const actual = pairs.filter(([f, t]) => canTransition(machine, f, t)).map(([f, t]) => `${f}>${t}`);
    expect(new Set(actual)).toEqual(expected);
  });

  it("every spec edge names real states", () => {
    for (const edge of expected) {
      const [from, to] = edge.split(">");
      expect(machine.states, edge).toContain(from);
      expect(machine.states, edge).toContain(to);
    }
  });
});
