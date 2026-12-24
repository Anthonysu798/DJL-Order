import { describe, expect, it } from "vitest";
import { budgetMonth, joinRefusal, judgeReferral, provenHandover, type JoinFacts, type ReferralFacts } from "./index.ts";

const now = new Date("2027-01-15T17:00:00Z");
const join: JoinFacts = { inviterId: "a", inviterMayEarn: true, friendId: "b", friendSince: now, friendHasOrdered: false, now };
const good: ReferralFacts = {
  phoneConfirmed: true, foodCents: 2500n, minFoodCents: 2500n, firstOrder: true, identityOf: "NEW", worksThere: false, eitherStopped: false,
  paidThisMonth: 4, perMonthMax: 5, paidEver: 19, lifetimeMax: 20, proof: "CODE", sameAddress: false, othersAtStore: 0, cardCompared: true,
};

describe("joining with an invitation (M11 §4.4)", () => {
  it.each([
    [{}, null], [{ inviterId: null }, "UNKNOWN_LINK"], [{ friendId: "a" }, "YOURSELF"], [{ inviterMayEarn: false }, "PAUSED"],
    [{ friendHasOrdered: true }, "ALREADY_CUSTOMER"], [{ friendSince: new Date("2027-01-14T16:59:59Z") }, "ALREADY_CUSTOMER"],
  ] as const)("EC-255: %#", (change, answer) => { expect(joinRefusal({ ...join, ...change })).toBe(answer); });
});

describe("a friend's first order (M11 §4.4)", () => {
  it("counts at exactly $25.00 and below the limits", () => { expect(judgeReferral(good)).toEqual({ ok: true, flags: [] }); });
  it.each([
    [{ phoneConfirmed: false }, "PHONE_NOT_CONFIRMED"], [{ foodCents: 2499n }, "FOOD_TOO_LITTLE"], [{ firstOrder: false }, "NOT_FIRST_ORDER"],
    [{ identityOf: "INVITER" }, "SAME_PERSON"], [{ identityOf: "SOMEBODY" }, "SEEN_BEFORE"], [{ worksThere: true }, "OWN_RESTAURANT"],
    [{ eitherStopped: true }, "EARNING_STOPPED"], [{ paidThisMonth: 5 }, "LIMIT"], [{ paidEver: 20 }, "LIMIT"],
  ] as const)("is refused, case %#", (change, reason) => { expect(judgeReferral({ ...good, ...change })).toEqual({ ok: false, reason }); });
  it("what can be honest is shown to a person instead", () => {
    expect(judgeReferral({ ...good, proof: "WITHOUT_CODE", sameAddress: true, othersAtStore: 2, cardCompared: false }))
      .toEqual({ ok: true, flags: ["HANDED_OVER_WITHOUT_CODE", "SAME_ADDRESS", "MANY_AT_ONE_STORE", "CARD_NOT_COMPARED"] });
  });
  it("only a code or a confirmed delivery proves the food was handed over", () => {
    expect((["CODE", "DELIVERED", "WITHOUT_CODE", "BY_ITSELF"] as const).map(provenHandover)).toEqual([true, true, false, false]);
  });
});

it("the budget month is a calendar month in Toronto (M11 §4.5)", () => {
  expect(budgetMonth(new Date("2027-02-01T04:59:00Z"))).toBe("2027-01-01");
  expect(budgetMonth(new Date("2027-02-01T05:00:00Z"))).toBe("2027-02-01");
});
