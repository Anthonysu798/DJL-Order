// A DJL Order credit on an order (M11 §4.3, 04 §3.4). The customer pays less, tax and fees stay on the full price, and DJL
// Order pays the difference: first by taking no fee, then by owing the restaurant the rest. Pure arithmetic; who may
// have a credit is decided elsewhere.
import { DomainError } from "../errors.ts";
import { assertNonNegative, type Cents } from "../money/index.ts";
import { allocateProRata } from "./lines.ts";
import type { CourierBilledTo, PricedQuote } from "./types.ts";
import type { ChargedParts } from "./refundAllocation.ts";
import { refundFeeShare, type RefundResponsibility } from "./refundPolicy.ts";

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

/** The money already given back for dishes, for the refund that takes the last of them. */
export interface LastDishes { readonly allDishes: ChargedParts; readonly returnedCents: Cents }

/** When every dish has been refunded, one by one or at once, the customer has the whole cash share of the dishes: the last refund
 *  carries the cents that rounding left behind. */
export function cashForDishes(picked: ChargedParts, paid: PaidShare, last: LastDishes | null): ChargedParts {
  const share = cashShare(picked, paid);
  if (paid.creditCents === 0n || !last) return share;
  const all = cashShare(last.allDishes, paid);
  const left = all.foodCents + all.taxCents - last.returnedCents - share.foodCents - share.taxCents;
  return left > 0n ? { ...share, foodCents: share.foodCents + left } : share;
}

/** Whether the restaurant is the one paying for this refund. Then it gives back the credit's part of the price too. */
export const borneByRestaurant = (r: RefundResponsibility, courierBilledTo: CourierBilledTo): boolean =>
  r === "RESTAURANT" || r === "CUSTOMER" || r === "CANCELED" || (r === "COURIER" && courierBilledTo === "RESTAURANT");

export interface CreditBackInput extends PaidShare {
  /** Everything that went back to the customer at the restaurant's cost so far, this time included. */
  readonly returnedCents: Cents;
  readonly alreadyBackCents: Cents;
}

/**
 * EC-254: the credit paid a part of every dish, so a refund the restaurant bears costs it that part as well: what we owe it shrinks,
 * below zero when our fee had covered some of the credit. Together with the customer's cash that is the dish's full
 * price, exactly what the same refund costs without a credit (04 §7.1). Rounded for the restaurant.
 */
export function creditBack(i: CreditBackInput): Cents {
  if (i.capturedCents <= 0n) return 0n;
  return atLeastZero((i.creditCents * min(i.returnedCents, i.capturedCents)) / i.capturedCents - i.alreadyBackCents);
}

/** One of the three ways our fee was paid, and how much of it earlier refunds gave back. */
export interface FeePart { readonly cents: Cents; readonly backCents: Cents }
export interface FeeReturnInput extends PaidShare {
  readonly responsibility: RefundResponsibility;
  readonly courierBilledTo: CourierBilledTo;
  /** The refund, in the customer's own money. */
  readonly amountCents: Cents;
  /** Our fee in the charge. */
  readonly charged: FeePart;
  /** The part we lowered it by to repay the restaurant (EC-265). */
  readonly repaid: FeePart;
  /** The part the credit paid: we took no fee for it. */
  readonly covered: FeePart;
}
export interface FeeReturn {
  /** Cash, from the fee we took. */
  readonly feeRefundCents: Cents;
  /** That debt is owed again. */
  readonly repaidBackCents: Cents;
  /** Owed to the restaurant from now on. */
  readonly coveredBackCents: Cents;
  readonly platformCreditCents: Cents;
}
const leftOf = (p: FeePart): Cents => atLeastZero(p.cents - p.backCents);

/** Who gives back what of our fee (04 §7.1), whichever way the restaurant paid it. A refund we bear ourselves leaves the credit alone. */
export function returnFee(i: FeeReturnInput): FeeReturn {
  const restaurant = borneByRestaurant(i.responsibility, i.courierBilledTo);
  const parts = restaurant ? [i.charged, i.repaid, i.covered] : [i.charged, i.repaid];
  const share = refundFeeShare({
    responsibility: i.responsibility, courierBilledTo: i.courierBilledTo,
    amountCents: restaurant ? i.amountCents + creditBack({ capturedCents: i.capturedCents, creditCents: i.creditCents, returnedCents: i.amountCents, alreadyBackCents: 0n }) : i.amountCents,
    applicationFeeCents: parts.reduce((n, p) => n + leftOf(p), 0n), feeReturnedCents: 0n,
  });
  let rest = share.feeRefundCents;
  const take = (p: FeePart): Cents => { const cents = min(rest, leftOf(p)); rest -= cents; return cents; };
  const [feeRefundCents, repaidBackCents] = [take(i.charged), take(i.repaid)];
  return { feeRefundCents, repaidBackCents, coveredBackCents: restaurant ? take(i.covered) : 0n, platformCreditCents: share.platformCreditCents };
}
