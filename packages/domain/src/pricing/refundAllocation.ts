// Refund allocation (04 §7.2 step 1, refunds.allocation) for a typed amount. Chosen items are valued in refundPolicy.ts,
// which also decides how much of DJL Order's fee goes back.
import { DomainError } from "../errors.ts";
import { type Cents } from "../money/index.ts";
import { allocateProRata } from "./lines.ts";

export interface ChargedParts {
  readonly foodCents: Cents;
  readonly taxCents: Cents;
  readonly serviceFeeCents: Cents;
  readonly deliveryFeeCents: Cents;
  readonly tipCents: Cents;
}

/** Splits `amount` across what the customer paid, pro rata with exact sums. */
export function allocateRefund(amount: Cents, parts: ChargedParts, capturedCents: Cents): ChargedParts {
  if (amount <= 0n || amount > capturedCents) throw new DomainError("REFUND_EXCEEDS_CAPTURED", "refund must be positive and within the captured amount");
  const [food = 0n, tax = 0n, service = 0n, delivery = 0n, tip = 0n] =
    allocateProRata(amount, [parts.foodCents, parts.taxCents, parts.serviceFeeCents, parts.deliveryFeeCents, parts.tipCents]);
  return { foodCents: food, taxCents: tax, serviceFeeCents: service, deliveryFeeCents: delivery, tipCents: tip };
}
