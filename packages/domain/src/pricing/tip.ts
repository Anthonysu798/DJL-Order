// Step 7 of specs/03 §2: tips are delivery-only, default none, rounded half-up to 10 cents, capped.
import { DomainError } from "../errors.ts";
import { type Cents, assertNonNegative } from "../money/index.ts";
import type { Fulfillment, TipInput } from "./types.ts";

const TIP_CAP_CENTS = 20_000n;

export function tipCents(tip: TipInput | undefined, fulfillment: Fulfillment, foodAfterDiscount: Cents): Cents {
  if (!tip || (tip.percent === undefined && tip.amountCents === undefined)) return 0n;
  if (fulfillment !== "DELIVERY") throw new DomainError("INVALID_TIP", "Tips apply to delivery orders only");
  if (tip.percent !== undefined && tip.amountCents !== undefined) {
    throw new DomainError("INVALID_TIP", "Give a tip percent or an amount, not both");
  }
  let amount: Cents;
  if (tip.percent !== undefined) {
    if (!Number.isInteger(tip.percent) || tip.percent < 0 || tip.percent > 100) {
      throw new DomainError("INVALID_TIP", "Tip percent must be a whole number 0–100");
    }
    const raw = foodAfterDiscount * BigInt(tip.percent); // in hundredths of a cent
    amount = ((raw + 500n) / 1000n) * 10n; // half-up to the nearest 10 cents
  } else {
    amount = assertNonNegative(tip.amountCents ?? 0n, "tip");
  }
  if (amount > TIP_CAP_CENTS || amount > foodAfterDiscount) {
    throw new DomainError("INVALID_TIP", "Tip exceeds $200 or 100% of the food subtotal");
  }
  return amount;
}
