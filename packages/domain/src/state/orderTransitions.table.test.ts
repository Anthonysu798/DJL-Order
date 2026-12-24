// specs/01 §4.1 table, transcribed by hand: every (from, to, actor, fulfillment) is allowed or rejected as specified.
import { describe, expect, it } from "vitest";
import { transitionOrder, type Actor, type OrderStatus } from "./orderTransitions.ts";

const STATUSES: OrderStatus[] = ["PLACED", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED", "COMPLETED", "REJECTED", "EXPIRED", "CANCELED"];
const ACTORS: Actor[] = ["CUSTOMER", "MERCHANT", "POS", "COURIER", "SYSTEM", "SUPPORT"];
const FULFILLMENTS = ["PICKUP", "DELIVERY"] as const;

// from>to:actors:fulfillments (P = pickup, D = delivery)
const SPEC = `
PLACED>ACCEPTED:MERCHANT,POS,SYSTEM:PD
PLACED>REJECTED:MERCHANT,POS:PD
PLACED>EXPIRED:SYSTEM:PD
PLACED>CANCELED:CUSTOMER,SYSTEM:PD
ACCEPTED>PREPARING:MERCHANT,POS:PD
ACCEPTED>READY:MERCHANT,POS:PD
PREPARING>READY:MERCHANT,POS:PD
READY>COMPLETED:MERCHANT,SYSTEM:P
ACCEPTED>OUT_FOR_DELIVERY:COURIER,MERCHANT:D
PREPARING>OUT_FOR_DELIVERY:COURIER,MERCHANT:D
READY>OUT_FOR_DELIVERY:COURIER,MERCHANT:D
OUT_FOR_DELIVERY>DELIVERED:COURIER,MERCHANT:D
OUT_FOR_DELIVERY>DELIVERY_FAILED:COURIER:D
DELIVERED>COMPLETED:SYSTEM:D
ACCEPTED>CANCELED:SUPPORT:PD
PREPARING>CANCELED:SUPPORT:PD
READY>CANCELED:SUPPORT:PD
DELIVERY_FAILED>COMPLETED:SUPPORT:PD
DELIVERY_FAILED>CANCELED:SUPPORT:PD`;

const allowed = new Set<string>();
for (const row of SPEC.trim().split("\n")) {
  const [edge, actors, ful] = row.split(":") as [string, string, string];
  for (const actor of actors.split(",")) for (const f of ful) allowed.add(`${edge}:${actor}:${f === "P" ? "PICKUP" : "DELIVERY"}`);
}

const t0 = new Date("2026-12-21T18:00:00Z");
const deadline = new Date("2026-12-21T18:03:00Z");

describe("order fulfillment: exhaustive table (11 × 11 × 6 actors × 2 fulfillments)", () => {
  it("accepts exactly the specified transitions when every guard is satisfied", () => {
    const actual = new Set<string>();
    for (const from of STATUSES) for (const to of STATUSES) for (const actor of ACTORS) for (const fulfillment of FULFILLMENTS) {
      // Guards satisfied: payment authorized, reason given; EXPIRED needs the deadline reached, ACCEPTED needs it not.
      const now = to === "EXPIRED" ? deadline : t0;
      try {
        transitionOrder({ from, to, actor, fulfillment, now, acceptDeadlineAt: deadline, paymentAuthorized: true, reason: "spec test" });
        actual.add(`${from}>${to}:${actor}:${fulfillment}`);
      } catch (error) {
        expect((error as { code?: string }).code).toBe("INVALID_TRANSITION");
      }
    }
    expect([...actual].sort()).toEqual([...allowed].sort());
  });
});
