// Refund rules that are money, not opinion (04 §7.1, 08 §2, 09 §1): what the chosen items are worth, how much of DJL Order's
// fee goes back to the restaurant, and who may approve how much. Limits count everything already refunded or waiting on
// the order, so splitting a refund never gets under one.
import { DomainError } from "../errors.ts";
import { assertNonNegative, type Cents } from "../money/index.ts";
import type { CourierBilledTo } from "./types.ts";

export type RefundResponsibility = "RESTAURANT" | "COURIER" | "PLATFORM" | "CUSTOMER" | "CANCELED";

export interface FeeShareInput {
  readonly responsibility: RefundResponsibility;
  readonly amountCents: Cents;
  readonly applicationFeeCents: Cents;
  /** Fee already given back, or promised, by this order's other refunds. */
  readonly feeReturnedCents: Cents;
  /** RESTAURANT: the courier company's contract is with the restaurant, which claims from it (M11 §4.6). Absent = PLATFORM. */
  readonly courierBilledTo?: CourierBilledTo;
}

export interface FeeShare {
  /** Returned from DJL Order's application fee. */
  readonly feeRefundCents: Cents;
  /** What DJL Order still owes the restaurant when the fee is too small to cover it. */
  readonly platformCreditCents: Cents;
}

export function refundFeeShare(i: FeeShareInput): FeeShare {
  assertNonNegative(i.applicationFeeCents, "applicationFeeCents");
  assertNonNegative(i.feeReturnedCents, "feeReturnedCents");
  const left = i.applicationFeeCents > i.feeReturnedCents ? i.applicationFeeCents - i.feeReturnedCents : 0n;
  if (i.responsibility === "RESTAURANT" || i.responsibility === "CUSTOMER") return { feeRefundCents: 0n, platformCreditCents: 0n };
  if (i.responsibility === "CANCELED") return { feeRefundCents: left, platformCreditCents: 0n };
  const fee = i.amountCents < left ? i.amountCents : left;
  // A courier mistake on the restaurant's own account: DJL Order gives back its own fee and nothing beyond it.
  if (i.responsibility === "COURIER" && i.courierBilledTo === "RESTAURANT") return { feeRefundCents: fee, platformCreditCents: 0n };
  return { feeRefundCents: fee, platformCreditCents: i.amountCents - fee };
}

export interface RefundableLine {
  readonly orderItemId: string;
  readonly quantity: number;
  readonly subtotalCents: Cents;
  readonly taxCents: Cents;
  /** Taken off when the restaurant accepted with changes: never charged, so never refundable. */
  readonly removed: number;
  /** In refunds that were not refused. */
  readonly refunded: number;
}

export interface LinePick { readonly orderItemId: string; readonly quantity: number }
export interface LinesValue { readonly foodCents: Cents; readonly taxCents: Cents }

export const refundableQuantity = (l: RefundableLine): number => Math.max(0, l.quantity - l.removed - l.refunded);

/** Worth of `quantity` more units. Cumulative rounding: refunding units one by one adds up to the line exactly. */
export function lineValue(l: RefundableLine, quantity: number): LinesValue {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > refundableQuantity(l)) {
    throw new DomainError("REFUND_NOT_ALLOWED", "more of this item than was charged", { order_item_id: l.orderItemId });
  }
  const upTo = (total: Cents, units: number) => (total * BigInt(units)) / BigInt(l.quantity);
  const from = l.refunded;
  const step = (total: Cents) => upTo(total, from + quantity) - upTo(total, from);
  return { foodCents: step(l.subtotalCents), taxCents: step(l.taxCents) };
}

export function valueOfPicks(lines: readonly RefundableLine[], picks: readonly LinePick[]): LinesValue {
  if (new Set(picks.map((p) => p.orderItemId)).size !== picks.length) throw new DomainError("REFUND_NOT_ALLOWED", "each item once");
  let food = 0n;
  let tax = 0n;
  for (const p of picks) {
    const line = lines.find((l) => l.orderItemId === p.orderItemId);
    if (!line) throw new DomainError("REFUND_NOT_ALLOWED", "that item is not on this order", { order_item_id: p.orderItemId });
    const v = lineValue(line, p.quantity);
    food += v.foodCents;
    tax += v.taxCents;
  }
  return { foodCents: food, taxCents: tax };
}

export type StaffRole = "SUPPORT" | "OPS" | "FINANCE" | "ADMIN";
export const MANAGER_REFUND_LIMIT_CENTS = 5_000n;
export const SECOND_PERSON_ABOVE_CENTS = 10_000n;
const STAFF_LIMIT: Readonly<Record<StaffRole, Cents>> = { SUPPORT: 5_000n, OPS: 10_000n, FINANCE: 10_000n, ADMIN: 10_000n };

/** Up to this much of an order a staff member may refund alone. Above $100 even an ADMIN needs a second person. */
export const staffRefundLimit = (role: StaffRole): Cents => STAFF_LIMIT[role];

/** Whether `approver` may be the second person. Above $100 at least one of the two is an ADMIN (04 §7.2, 09 §1). */
export function mayApproveRefund(approver: StaffRole, requester: StaffRole, orderTotalRefundCents: Cents): boolean {
  if (orderTotalRefundCents <= STAFF_LIMIT[approver]) return true;
  return approver === "ADMIN" || (approver === "FINANCE" && requester === "ADMIN");
}
