// 09 §6.2: the funnel's wire shape is closed. Nothing about a person, an order or an invitation can ride along.
import { describe, expect, it } from "vitest";
import { FUNNEL_REASONS, ReferralFunnel, ReferralFunnelQuery } from "./referralFunnel.ts";

const funnel = {
  days: 30, from: "2026-11-24T17:00:00.000Z", to: "2026-12-24T17:00:00.000Z",
  steps: [
    { step: "JOINED", count: 9, rate_bps: null, waiting: 0, ended: 0 }, { step: "ORDER_COUNTED", count: 7, rate_bps: 7778, waiting: 1, ended: 1 },
    { step: "EARNED", count: 3, rate_bps: 4286, waiting: 2, ended: 2 }, { step: "PAID", count: 1, rate_bps: 3333, waiting: 1, ended: 1 },
  ],
  waiting_for_budget: 1, refused: [{ reason: "REFUNDED", count: 2 }, { reason: "OTHER", count: 1 }], undone: 1,
  money: { earned_cents: 3000, waiting_cents: 1000, paid_cents: 1000, taken_back_cents: 1000 },
  inviters: { total: 4, one: 2, few: 2, many: 0, top: [{ rank: 1, joined: 4, counted: 4, paid: 0, refused: 3, share_bps: 4444 }] },
};

describe("referral funnel contract", () => {
  it("accepts the funnel, and an empty one", () => {
    expect(ReferralFunnel.parse(funnel).steps).toHaveLength(4);
    const nobody = { ...funnel, steps: funnel.steps.map((s) => ({ ...s, count: 0, rate_bps: null, waiting: 0, ended: 0 })), refused: [], inviters: { total: 0, one: 0, few: 0, many: 0, top: [] } };
    expect(ReferralFunnel.safeParse(nobody).success).toBe(true);
  });

  it("rejects anything that could name somebody, money that isn't whole cents, and a share over all of them", () => {
    const top = funnel.inviters.top[0];
    const bad = [
      { ...funnel, inviters: { ...funnel.inviters, top: [{ ...top, user_id: "01940000-0000-7000-8000-000000000001" }] } },
      { ...funnel, inviters: { ...funnel.inviters, top: [{ ...top, email_masked: "m***@example.test" }] } },
      { ...funnel, inviters: { ...funnel.inviters, top: Array.from({ length: 6 }, (_, i) => ({ ...top, rank: i + 1 })) } },
      { ...funnel, referrals: [] }, { ...funnel, days: 14 }, { ...funnel, steps: funnel.steps.slice(0, 3) },
      { ...funnel, money: { ...funnel.money, paid_cents: 10.5 } }, { ...funnel, money: { ...funnel.money, taken_back_cents: -500 } },
      { ...funnel, steps: funnel.steps.map((s) => ({ ...s, rate_bps: 10_001 })) }, { ...funnel, refused: [{ reason: "BECAUSE", count: 1 }] },
      { ...funnel, refused: [{ reason: "STAFF", count: 1, referral_id: "01940000-0000-7000-8000-000000000002" }] },
    ];
    for (const b of bad) expect(ReferralFunnel.safeParse(b).success, JSON.stringify(b).slice(-120)).toBe(false);
  });

  it("the period is 7, 30 or 90 days, 30 when it isn't said, and nothing else can be asked", () => {
    expect(ReferralFunnelQuery.parse({})).toEqual({ days: "30" });
    expect(ReferralFunnelQuery.parse({ days: "90" })).toEqual({ days: "90" });
    for (const bad of [{ days: "14" }, { days: "30d" }, { days: 30 }, { days: "30", inviter: "1" }, { days: "7", from: "2020-01-01" }]) expect(ReferralFunnelQuery.safeParse(bad).success).toBe(false);
  });

  it("names every reason the rules can give once, and one for those it doesn't know", () => {
    expect(new Set(FUNNEL_REASONS).size).toBe(FUNNEL_REASONS.length);
    expect(FUNNEL_REASONS).toContain("OTHER");
  });
});
