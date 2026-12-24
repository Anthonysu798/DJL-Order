// A DJL Order credit on an order (M11 §4.3, 04 §3.4). The customer pays less, tax and fees stay on the full price, and DJL
// Order pays the difference: first by taking no fee, then by owing the restaurant the rest. Pure arithmetic; who may
// have a credit is decided elsewhere.
import { DomainError } from "../errors.ts";
import { assertNonNegative, type Cents } from "../money/index.ts";
import { allocateProRata } from "./lines.ts";
import type { CourierBilledTo, PricedQuote } from "./types.ts";
import type { ChargedParts } from "./refundAllocation.ts";
import type { RefundResponsibility } from "./refundPolicy.ts";

export const CREDIT_PER_ORDER_MAX_CENTS = 500n;
/** Food, before tax and fees, that an order needs before a credit applies. */
export const CREDIT_MIN_FOOD_CENTS = 1_500n;
/** What the card always pays. */
export const MIN_CHARGE_CENTS = 100n;
/** Stripe documents our fee as "a positive value", so a repayment never takes the last cent of one (04 §3.4). */
export const SMALLEST_FEE_CENTS = 1n;

const min = (a: Cents, b: Cents): Cents => (a < b ? a : b);
const atLeastZero = (a: Cents): Cents => (a > 0n ? a : 0n);

export interface UsableCreditInput { readonly availableCents: Cents; readonly foodCents: Cents; readonly fullTotalCents: Cents }

/** How much of a person's credit this order takes; 0 when the order is too small. */
export function usableCredit(i: UsableCreditInput): Cents {
  assertNonNegative(i.availableCents, "availableCents");
  if (i.foodCents < CREDIT_MIN_FOOD_CENTS) return 0n;
  return creditThatFits(i.availableCents, i.fullTotalCents);
}

/** EC-253: after dishes were removed the credit stays, but never so that less than $1.00 is charged. */
export function creditThatFits(creditCents: Cents, fullTotalCents: Cents): Cents {
  return min(min(assertNonNegative(creditCents, "creditCents"), CREDIT_PER_ORDER_MAX_CENTS), atLeastZero(fullTotalCents - MIN_CHARGE_CENTS));
}

export interface CreditSplit {
  /** What the card pays. */
  readonly chargeCents: Cents;
  /** Our fee in that charge. 0 = send no fee at all. */
  readonly feeCents: Cents;
  /** The part of the credit our fee could not cover: owed to the restaurant (EC-252). */
  readonly owedCents: Cents;
}

export function splitCredit(i: { readonly fullTotalCents: Cents; readonly fullFeeCents: Cents; readonly creditCents: Cents }): CreditSplit {
  assertNonNegative(i.creditCents, "creditCents");
  assertNonNegative(i.fullFeeCents, "fullFeeCents");
  const chargeCents = i.fullTotalCents - i.creditCents;
  if (i.creditCents > 0n && chargeCents < MIN_CHARGE_CENTS) throw new DomainError("INVALID_AMOUNT", "A credit has to leave at least $1.00 to pay");
  return { chargeCents, feeCents: atLeastZero(i.fullFeeCents - i.creditCents), owedCents: atLeastZero(i.creditCents - i.fullFeeCents) };
}

/** The same price with a credit taken off. Everything but the total and our fee keeps its full amount. */
export function applyCredit(priced: PricedQuote, creditCents: Cents): PricedQuote {
  if (priced.credit) throw new DomainError("INVALID_AMOUNT", "One credit per order");
  if (creditCents === 0n) return priced;
  const s = splitCredit({ fullTotalCents: priced.totalCents, fullFeeCents: priced.applicationFeeCents, creditCents });
  return { ...priced, totalCents: s.chargeCents, applicationFeeCents: s.feeCents, credit: { creditCents, owedCents: s.owedCents } };
}

/** What the fee was before the credit, from the two numbers a stored price keeps. */
export const feeBeforeCredit = (i: { readonly feeCents: Cents; readonly creditCents: Cents; readonly owedCents: Cents }): Cents => i.feeCents + i.creditCents - i.owedCents;

/** What we give back to a restaurant through the fee of this order. */
export function repayFromFee(i: { readonly owedCents: Cents; readonly feeCents: Cents }): Cents {
  return min(atLeastZero(i.owedCents), atLeastZero(i.feeCents - SMALLEST_FEE_CENTS));
}

export interface PaidShare {
  /** What the card paid. */
  readonly capturedCents: Cents;
  readonly creditCents: Cents;
}

/** A refund is cash the customer really paid, so a dish is worth its share of that: with a credit, a little less than its price. */
export function cashShare(value: ChargedParts, paid: PaidShare): ChargedParts {
  if (paid.creditCents === 0n) return value;
  const parts = [value.foodCents, value.taxCents, value.serviceFeeCents, value.deliveryFeeCents, value.tipCents];
  const worth = parts.reduce((n, p) => n + p, 0n);
  const cash = (worth * paid.capturedCents) / (paid.capturedCents + paid.creditCents);
  const [food = 0n, tax = 0n, service = 0n, delivery = 0n, tip = 0n] = allocateProRata(cash, parts);
  return { foodCents: food, taxCents: tax, serviceFeeCents: service, deliveryFeeCents: delivery, tipCents: tip };
}

/** Whether the restaurant is the one paying for this refund. Only then does what we owe it for the credit shrink too. */
export const borneByRestaurant = (r: RefundResponsibility, courierBilledTo: CourierBilledTo): boolean =>
  r === "RESTAURANT" || r === "CUSTOMER" || r === "CANCELED" || (r === "COURIER" && courierBilledTo === "RESTAURANT");

export interface OwedUndoneInput {
  /** What was owed for this order's credit when it was charged. */
  readonly owedCents: Cents;
  readonly capturedCents: Cents;
  /** Everything that went back to the customer at the restaurant's cost so far, this time included. */
  readonly returnedCents: Cents;
  readonly alreadyUndoneCents: Cents;
}

/** EC-254: what we owe follows the money, by the same share. Rounded for the restaurant; a full refund leaves nothing. */
export function owedUndone(i: OwedUndoneInput): Cents {
  if (i.capturedCents <= 0n) return 0n;
  const target = (i.owedCents * min(i.returnedCents, i.capturedCents)) / i.capturedCents;
  return atLeastZero(target - i.alreadyUndoneCents);
}

export interface FeeReturnInput {
  /** How much of our fee this refund gives back, counted on the fee before we lowered it for a repayment. */
  readonly shareCents: Cents;
  readonly chargedFeeCents: Cents;
  readonly feeReturnedCents: Cents;
  readonly repaidCents: Cents;
  readonly repaidUndoneCents: Cents;
}

/** EC-265: the fee we took goes back as cash; the part that was a repayment never came to us, so that debt is owed again. */
export function splitFeeReturn(i: FeeReturnInput): { readonly feeRefundCents: Cents; readonly repaidUndoneCents: Cents } {
  const feeRefundCents = min(i.shareCents, atLeastZero(i.chargedFeeCents - i.feeReturnedCents));
  return { feeRefundCents, repaidUndoneCents: min(i.shareCents - feeRefundCents, atLeastZero(i.repaidCents - i.repaidUndoneCents)) };
}
