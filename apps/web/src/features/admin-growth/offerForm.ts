// The offer as an ADMIN types it, and back. Dollars become cents without floating point; what doesn't fit comes back as null
// and the API checks again.
import { GrowthTerms } from "@maple/contracts";
import type { Locale } from "@maple/i18n";
import { centsToInput, parsePriceToCents } from "../price-input/index.ts";

export const MONEY_FIELDS = ["monthly_budget_cents", "referral_each_cents", "referral_min_food_cents", "reward_cents", "reward_min_food_cents"] as const;
export const COUNT_FIELDS = ["hold_days", "per_month_max", "lifetime_max", "reward_orders"] as const;
export type OfferField = (typeof MONEY_FIELDS)[number] | (typeof COUNT_FIELDS)[number];
export type OfferInput = Readonly<Record<OfferField, string>> & { readonly review_every_referral: boolean; readonly refuse_unknown_phone: boolean };

export function toInput(terms: GrowthTerms, locale: Locale): OfferInput {
  const text = Object.fromEntries([...MONEY_FIELDS.map((f) => [f, centsToInput(terms[f], locale)]), ...COUNT_FIELDS.map((f) => [f, String(terms[f])])]) as Record<OfferField, string>;
  return { ...text, review_every_referral: terms.review_every_referral, refuse_unknown_phone: terms.unknown_phone === "REFUSE" };
}

export function fromInput(input: OfferInput): GrowthTerms | null {
  const numbers: Record<string, number | null> = {};
  for (const f of MONEY_FIELDS) numbers[f] = parsePriceToCents(input[f]);
  for (const f of COUNT_FIELDS) numbers[f] = /^\d{1,4}$/.test(input[f].trim()) ? Number.parseInt(input[f].trim(), 10) : null;
  const parsed = GrowthTerms.safeParse({ ...numbers, review_every_referral: input.review_every_referral, unknown_phone: input.refuse_unknown_phone ? "REFUSE" : "FLAG" });
  return parsed.success ? parsed.data : null;
}
