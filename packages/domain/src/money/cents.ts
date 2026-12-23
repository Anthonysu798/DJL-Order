// Money is always integer cents (CAD). bigint inside the domain; safe-integer numbers only at JSON edges.
import { DomainError } from "../errors.ts";

export type Cents = bigint;

export function cents(value: number | bigint): Cents {
  if (typeof value === "number" && !Number.isSafeInteger(value)) {
    throw new DomainError("INVALID_AMOUNT", `Not an integer number of cents: ${value}`);
  }
  return BigInt(value);
}

export function assertNonNegative(value: Cents, label: string): Cents {
  if (value < 0n) throw new DomainError("INVALID_AMOUNT", `${label} must not be negative`, { label });
  return value;
}

export function sumCents(values: readonly Cents[]): Cents {
  return values.reduce((total, value) => total + value, 0n);
}

/** amount × numerator ÷ denominator, rounded half-up. Non-negative amounts only. */
export function mulDivHalfUp(amount: Cents, numerator: bigint, denominator: bigint): Cents {
  assertNonNegative(amount, "amount");
  if (numerator < 0n || denominator <= 0n) throw new DomainError("INVALID_AMOUNT", "Invalid ratio");
  return (2n * amount * numerator + denominator) / (2n * denominator);
}

/** Converts to a JSON-safe number for contracts; throws if it would lose precision. */
export function toJsonCents(value: Cents): number {
  const asNumber = Number(value);
  if (!Number.isSafeInteger(asNumber)) throw new DomainError("INVALID_AMOUNT", "Amount exceeds safe integer range");
  return asNumber;
}
