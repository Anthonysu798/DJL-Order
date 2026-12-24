import { describe, expect, it } from "vitest";
import { fromInput, toInput } from "./offerForm.ts";

const TERMS = {
  monthly_budget_cents: 20_000, referral_each_cents: 500, referral_min_food_cents: 2_500, hold_days: 7, per_month_max: 5, lifetime_max: 20, review_every_referral: true,
  reward_cents: 300, reward_orders: 10, reward_min_food_cents: 2_500, unknown_phone: "FLAG" as const,
};

describe("the offer form (M11 §4.4)", () => {
  it("reads back exactly what it shows, in English and French", () => {
    for (const locale of ["en-CA", "fr-CA"] as const) expect(fromInput(toInput(TERMS, locale))).toEqual(TERMS);
    expect(toInput(TERMS, "fr-CA").referral_each_cents).toBe("5,00");
  });
  it("refuses more than $5.00 a person, a wait under 7 days, and anything that isn't a number", () => {
    const input = toInput(TERMS, "en-CA");
    for (const bad of [{ referral_each_cents: "5.01" }, { hold_days: "6" }, { reward_orders: "ten" }, { monthly_budget_cents: "" }]) expect(fromInput({ ...input, ...bad })).toBeNull();
  });
});
