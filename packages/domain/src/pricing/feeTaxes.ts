// How much of an order's tax belongs to the service fee and to the delivery fee (04 §3, 09 §7 statement columns). The
// same calculation as priceCart steps 5 and 6: fees are always taxed at the full rate.
import type { Cents } from "../money/index.ts";
import { taxFor, totalTax, type Province, type TaxRules } from "../tax/index.ts";

export function feeTaxes(input: { readonly province: Province; readonly rules: TaxRules; readonly serviceFeeCents: Cents; readonly deliveryFeeCents: Cents }): { readonly service: Cents; readonly delivery: Cents } {
  const ctx = { province: input.province, rules: input.rules };
  return { service: totalTax(taxFor(input.serviceFeeCents, "SERVICE_FEE", ctx)), delivery: totalTax(taxFor(input.deliveryFeeCents, "DELIVERY", ctx)) };
}
