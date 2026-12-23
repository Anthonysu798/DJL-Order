import { describe, expect, it } from "vitest";
import { compareFees, utcDay } from "./reconcileFees.ts";

const day = utcDay(new Date("2027-01-15T17:00:00Z"));
const fee = (id: string, pi: string | null, amount: number, at = "2027-01-15T12:00:00Z") =>
  ({ feeId: id, accountId: "acct_1", paymentIntentId: pi, amountCents: amount, refundedCents: 0, createdAt: new Date(at), livemode: false });

describe("finance.daily fee matching (04 §11)", () => {
  it("uses the UTC day", () => {
    expect(day.runDate).toBe("2027-01-15");
    expect(day.to.getTime() - day.from.getTime()).toBe(86_400_000);
  });
  it("is clean when every fee matches a captured payment", () => {
    const known = [{ order_id: "o1", payment_intent_id: "pi_1", application_fee_cents: "300" }];
    expect(compareFees([fee("fee_1", "pi_1", 300)], known, known, day)).toEqual([]);
  });
  it("reports mismatched, missing and orphan fees; fees outside the day only help matching", () => {
    const captured = [
      { order_id: "o1", payment_intent_id: "pi_1", application_fee_cents: "300" },
      { order_id: "o2", payment_intent_id: "pi_2", application_fee_cents: "250" },
      { order_id: "o3", payment_intent_id: "pi_3", application_fee_cents: "0" },
      { order_id: "o4", payment_intent_id: "pi_4", application_fee_cents: "100" },
    ];
    const fees = [fee("fee_1", "pi_1", 299), fee("fee_x", "pi_other", 50), fee("fee_y", null, 40), fee("fee_4", "pi_4", 100, "2027-01-16T00:20:00Z")];
    const kinds = compareFees(fees, captured, captured.slice(0, 2).concat(captured[3] ?? []), day).map((i) => [i.kind, i.orderId ?? i.externalRef]);
    expect(kinds).toEqual([
      ["APP_FEE_MISMATCH", "o1"], ["ORPHAN_STRIPE_CHARGE", "fee_x"], ["ORPHAN_STRIPE_CHARGE", "fee_y"], ["MISSING_APP_FEE", "o2"],
    ]);
  });
});
