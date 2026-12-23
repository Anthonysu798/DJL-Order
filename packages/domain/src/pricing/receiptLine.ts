// One line of a receipt after the restaurant took items off (04 §6). The unit price already includes the options.
import { DomainError } from "../errors.ts";
import type { Cents } from "../money/index.ts";

export function receiptLine(l: { readonly unitCents: Cents; readonly quantity: number; readonly removed: number }): { quantity: number; lineCents: Cents } {
  const quantity = l.quantity - l.removed;
  if (quantity < 0) throw new DomainError("INVALID_AMOUNT", "More was removed than ordered");
  return { quantity, lineCents: l.unitCents * BigInt(quantity) };
}
