import { describe, expect, it } from "vitest";
import { compareFees, booksDay } from "./reconcileFees.ts";

const day = booksDay(new Date("2027-01-15T17:00:00Z"));
const fee = (id: string, pi: string | null, amount: number, at = "2027-01-15T12:00:00Z") =>
  ({ feeId: id, accountId: "acct_1", paymentIntentId: pi, amountCents: amount, refundedCents: 0, createdAt: new Date(at), livemode: false });

describe("finance.daily fee matching (04 §11)", () => {
  it("uses Toronto's day: a late dinner belongs to its evening, and the days of the clock change are 23 and 25 hours", () => {
    expect(day).toEqual({ runDate: "2027-01-15", from: new Date("2027-01-15T05:00:00Z"), to: new Date("2027-01-16T05:00:00Z") });
    expect(booksDay(new Date("2027-01-16T04:30:00Z")).runDate).toBe("2027-01-15");
    const hours = (at: string) => { const d = booksDay(new Date(at)); return (d.to.getTime() - d.from.getTime()) / 3_600_000; };
    expect([hours("2027-03-14T17:00:00Z"), hours("2027-11-07T17:00:00Z")]).toEqual([23, 25]);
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
    const fees = [fee("fee_1", "pi_1", 299), fee("fee_x", "pi_other", 50), fee("fee_y", null, 40), fee("fee_4", "pi_4", 100, "2027-01-16T05:20:00Z")];
    const kinds = compareFees(fees, captured, captured.slice(0, 2).concat(captured[3] ?? []), day).map((i) => [i.kind, i.orderId ?? i.externalRef]);
    expect(kinds).toEqual([
      ["APP_FEE_MISMATCH", "o1"], ["ORPHAN_STRIPE_CHARGE", "fee_x"], ["ORPHAN_STRIPE_CHARGE", "fee_y"], ["MISSING_APP_FEE", "o2"],
    ]);
  });
});
