// Application fee = what the platform keeps from the restaurant's charge (specs/04 §3).
import type { Cents } from "../money/index.ts";
import { taxFor, totalTax, type TaxContext } from "../tax/index.ts";
import type { CourierBilledTo, DeliveryMode, FeePolicy } from "./types.ts";

export interface ApplicationFeeInput {
  readonly feePolicy: FeePolicy;
  readonly serviceFeeCents: Cents;
  readonly serviceFeeTaxCents: Cents;
  readonly deliveryMode?: DeliveryMode;
  /** RESTAURANT: the courier company bills the restaurant, so delivery fee, its tax and the tip stay in its charge. */
  readonly courierBilledTo?: CourierBilledTo;
  readonly deliveryFeeCents: Cents;
  readonly deliveryTaxCents: Cents;
  readonly tipCents: Cents;
  readonly restaurantSubsidyCents: Cents;
}

export function applicationFeeCents(input: ApplicationFeeInput, tax: TaxContext): Cents {
  let fee = 0n;
  if (input.feePolicy.payer === "CUSTOMER") {
    fee += input.serviceFeeCents + input.serviceFeeTaxCents;
  } else {
    fee += input.feePolicy.amountCents + totalTax(taxFor(input.feePolicy.amountCents, "SERVICE_FEE", tax));
  }
  if (input.deliveryMode === "PLATFORM_COURIER_API" && input.courierBilledTo !== "RESTAURANT") {
    // The courier is paid by the platform, so delivery fee, its tax, the tip and any restaurant subsidy pass through.
    const subsidyTax = totalTax(taxFor(input.restaurantSubsidyCents, "DELIVERY", tax));
    fee += input.deliveryFeeCents + input.deliveryTaxCents + input.tipCents + input.restaurantSubsidyCents + subsidyTax;
  }
  return fee;
}
