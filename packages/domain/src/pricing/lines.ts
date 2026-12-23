// Steps 1–3 of specs/03 §2: line amounts and pro-rata discount allocation.
import { DomainError } from "../errors.ts";
import { type Cents, assertNonNegative, sumCents } from "../money/index.ts";
import type { PricedLineInput } from "./types.ts";

const MAX_QTY = 99;

function assertQty(qty: number, label: string): void {
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
    throw new DomainError("INVALID_QUANTITY", `${label} quantity must be 1–${MAX_QTY}`, { qty });
  }
}

export function unitCents(line: PricedLineInput): Cents {
  assertQty(line.qty, "line");
  assertNonNegative(line.unitPriceCents, "unit price");
  let unit = line.unitPriceCents;
  for (const option of line.options) {
    assertQty(option.qty, "option");
    unit += option.priceDeltaCents * BigInt(option.qty);
  }
  // EC-031: negative option deltas are allowed, but a line can never pay the customer (same floor as the cart shows).
  return unit < 0n ? 0n : unit;
}

export function lineSubtotal(line: PricedLineInput): Cents {
  return unitCents(line) * BigInt(line.qty);
}

/** Splits `discount` across amounts in proportion, using the largest-remainder method so parts sum exactly. */
export function allocateProRata(discount: Cents, amounts: readonly Cents[]): Cents[] {
  assertNonNegative(discount, "discount");
  const total = sumCents(amounts);
  if (discount > total) throw new DomainError("INVALID_AMOUNT", "Discount exceeds subtotal");
  if (discount === 0n || total === 0n) return amounts.map(() => 0n);
  const shares = amounts.map((amount, index) => {
    const exact = discount * amount;
    return { index, floor: exact / total, remainder: exact % total };
  });
  let leftover = discount - sumCents(shares.map((s) => s.floor));
  const byRemainder = [...shares].sort((a, b) => (b.remainder === a.remainder ? a.index - b.index : b.remainder > a.remainder ? 1 : -1));
  const result = shares.map((s) => s.floor);
  for (const share of byRemainder) {
    if (leftover === 0n) break;
    result[share.index] = (result[share.index] ?? 0n) + 1n;
    leftover -= 1n;
  }
  return result;
}
