import { describe, expect, it } from "vitest";
import { DomainError } from "../errors.ts";
import { forAll, type Rng } from "../property/index.ts";
import { CA_2026_12_1 } from "../tax/index.ts";
import { repriceAfterRemovals } from "./acceptWithChanges.ts";
import {
  applyCredit, borneByRestaurant, cashForDishes, cashShare, creditBack, creditThatFits, feeBeforeCredit, repayFromFee, returnFee, splitCredit, usableCredit,
} from "./credit.ts";
import { priceCart } from "./priceCart.ts";
import { type ChargedParts } from "./refundAllocation.ts";
import { type RefundResponsibility } from "./refundPolicy.ts";
import type { CourierBilledTo, FeePolicy, PriceCartInput } from "./types.ts";

const order = (over: Partial<PriceCartInput> = {}): PriceCartInput => ({
  lines: [{ lineId: "a", unitPriceCents: 2500n, qty: 1, taxCategory: "PREPARED_FOOD", options: [] }],
  feePolicy: { payer: "CUSTOMER", amountCents: 100n }, taxRules: CA_2026_12_1, province: "ON", fulfillment: "PICKUP", ...over,
});
const courier = (billedTo: CourierBilledTo) => ({ fulfillment: "DELIVERY" as const, delivery: { customerFeeCents: 699n, mode: "PLATFORM_COURIER_API" as const, billedTo } });
const money = (i: PriceCartInput) => {
  const p = applyCredit(priceCart(i), 500n);
  return [p.totalCents, p.applicationFeeCents, p.credit?.owedCents];
};

describe("golden: $25.00 of food in Ontario with a $5.00 credit (M11 §4.3)", () => {
  it("pickup: the customer pays $24.38, our fee is $0.00 and we owe the restaurant $3.87; tax stays on the full price", () => {
    const p = applyCredit(priceCart(order()), 500n);
    expect(p).toMatchObject({ subtotalCents: 2500n, foodTaxCents: 325n, taxCents: 338n, totalCents: 2438n, applicationFeeCents: 0n, credit: { creditCents: 500n, owedCents: 387n } });
  });
  it("the restaurant's own courier account (billed_to RESTAURANT): the same fee and debt, delivery stays with it", () => {
    expect(money(order(courier("RESTAURANT")))).toEqual([2438n + 790n, 0n, 387n]);
  });
  it("our courier account: the credit fits inside our fee, so nothing is owed", () => {
    expect(money(order(courier("PLATFORM")))).toEqual([2438n + 790n, 113n + 790n - 500n, 0n]);
  });
  it("own drivers", () => {
    expect(money(order({ fulfillment: "DELIVERY", delivery: { customerFeeCents: 500n, mode: "MERCHANT_DRIVERS" } }))).toEqual([2438n + 565n, 0n, 387n]);
  });
  it("a store that pays the fee itself: $1.13 less for the customer, the same $3.87 owed", () => {
    expect(money(order({ feePolicy: { payer: "MERCHANT", amountCents: 100n } }))).toEqual([2325n, 0n, 387n]);
  });
  it("a store without a fee: the whole credit is owed", () => {
    expect(money(order({ feePolicy: { payer: "MERCHANT", amountCents: 0n } }))).toEqual([2325n, 0n, 500n]);
  });
});

describe("how much of a credit is used", () => {
  it.each([[500n, 1500n, 1808n, 500n], [500n, 1499n, 1807n, 0n], [9000n, 9000n, 9999n, 500n], [120n, 2500n, 2938n, 120n], [0n, 2500n, 2938n, 0n]] as const)(
    "has %d, food %d, total %d → uses %d", (availableCents, foodCents, fullTotalCents, used) => { expect(usableCredit({ availableCents, foodCents, fullTotalCents })).toBe(used); });
  it("EC-253: after removed dishes at least $1.00 is charged, whatever is left", () => {
    expect([creditThatFits(500n, 900n), creditThatFits(500n, 599n), creditThatFits(500n, 100n), creditThatFits(500n, 40n)]).toEqual([500n, 499n, 0n, 0n]);
    expect(() => splitCredit({ fullTotalCents: 599n, fullFeeCents: 113n, creditCents: 500n })).toThrow("leave at least $1.00");
  });
  it("one credit per order, and the fee before it can be read back", () => {
    const p = applyCredit(priceCart(order()), 500n);
    expect(() => applyCredit(p, 1n)).toThrow("One credit per order");
    expect(feeBeforeCredit({ feeCents: 0n, creditCents: 500n, owedCents: 387n })).toBe(113n);
  });
  it("a repayment leaves one cent of fee, because Stripe asks for a positive one", () => {
    expect([repayFromFee({ owedCents: 387n, feeCents: 113n }), repayFromFee({ owedCents: 50n, feeCents: 113n }), repayFromFee({ owedCents: -20n, feeCents: 113n }), repayFromFee({ owedCents: 5n, feeCents: 0n })])
      .toEqual([112n, 50n, 0n, 0n]);
  });
});

const partsOf = (p: ReturnType<typeof priceCart>): ChargedParts =>
  ({ foodCents: p.subtotalCents, taxCents: p.taxCents, serviceFeeCents: p.serviceFeeCents, deliveryFeeCents: p.deliveryFeeCents, tipCents: p.tipCents });
const total = (p: ChargedParts) => p.foodCents + p.taxCents + p.serviceFeeCents + p.deliveryFeeCents + p.tipCents;
const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;

/** One order from price to its last refund, moving money exactly as core does, with everybody's books beside it. */
class Books {
  restaurant: bigint; djl: bigint; customer: bigint; // cash plus what we owe the restaurant
  returned = 0n; borneReturned = 0n; creditBack = 0n; feeReturned = 0n; repaidBack = 0n; coveredBack = 0n;
  readonly full: bigint; readonly fullFee: bigint; readonly owed: bigint; readonly fee: bigint; readonly repaid: bigint; readonly captured: bigint; readonly credit: bigint;
  readonly billedTo: CourierBilledTo; readonly parts: ChargedParts;
  constructor(i: { priced: ReturnType<typeof priceCart>; full: bigint; fullFee: bigint; olderDebt: bigint; billedTo: CourierBilledTo }) {
    const p = i.priced;
    this.full = i.full; this.fullFee = i.fullFee; this.captured = p.totalCents; this.credit = p.credit?.creditCents ?? 0n; this.owed = p.credit?.owedCents ?? 0n;
    this.repaid = repayFromFee({ owedCents: i.olderDebt, feeCents: p.applicationFeeCents });
    this.fee = p.applicationFeeCents - this.repaid;
    this.billedTo = i.billedTo; this.parts = partsOf(p);
    this.customer = -this.captured;
    this.restaurant = this.captured - this.fee + this.owed - this.repaid;
    this.djl = this.fee - this.owed + this.repaid;
  }
  refund(cash: bigint, fault: RefundResponsibility): void {
    const paid = { capturedCents: this.captured, creditCents: this.credit };
    const back = returnFee({
      ...paid, responsibility: fault, courierBilledTo: this.billedTo, amountCents: cash, charged: { cents: this.fee, backCents: this.feeReturned }, repaid: { cents: this.repaid, backCents: this.repaidBack },
      covered: { cents: this.credit - this.owed, backCents: this.coveredBack },
    });
    let credit = 0n;
    this.returned += cash;
    if (borneByRestaurant(fault, this.billedTo)) {
      this.borneReturned += cash;
      credit = creditBack({ ...paid, returnedCents: this.borneReturned, alreadyBackCents: this.creditBack });
    }
    this.feeReturned += back.feeRefundCents; this.repaidBack += back.repaidBackCents; this.coveredBack += back.coveredBackCents; this.creditBack += credit;
    const fromUs = back.platformCreditCents + back.feeRefundCents + back.repaidBackCents + back.coveredBackCents - credit;
    this.customer += cash;
    this.restaurant += fromUs - cash;
    this.djl -= fromUs;
  }
  /** What the customer got back at the restaurant's cost, at the dishes' full price: rounded up. */
  bornePrice(): bigint { return ceilDiv(this.borneReturned * this.full, this.captured); }
}

const POLICIES: readonly FeePolicy[] = [{ payer: "CUSTOMER", amountCents: 100n }, { payer: "MERCHANT", amountCents: 100n }, { payer: "MERCHANT", amountCents: 0n }];
function randomOrder(r: Rng): PriceCartInput {
  const fulfillment = r.bool() ? "DELIVERY" as const : "PICKUP" as const;
  return {
    lines: Array.from({ length: r.int(1, 5) }, (_, i) => ({ lineId: `l${i}`, unitPriceCents: r.bigint(300n, 4_000n), qty: r.int(1, 4), taxCategory: r.pick(["PREPARED_FOOD", "BEVERAGE"] as const), options: [] })),
    feePolicy: r.pick(POLICIES), taxRules: CA_2026_12_1, province: r.pick(["ON", "AB", "NS", "QC"] as const), fulfillment,
    ...(fulfillment === "DELIVERY" ? {
      delivery: { customerFeeCents: r.bigint(0n, 1_200n), mode: r.pick(["PLATFORM_COURIER_API", "MERCHANT_DRIVERS"] as const), billedTo: r.pick(["PLATFORM", "RESTAURANT"] as const) },
      tip: { amountCents: r.bigint(0n, 300n) },
    } : {}),
  };
}

function randomBooks(r: Rng): Books | null {
  const input = randomOrder(r);
  let priced = priceCart(input);
  const credit = usableCredit({ availableCents: r.bigint(0n, 900n), foodCents: priced.subtotalCents, fullTotalCents: priced.totalCents });
  if (r.bool(0.4)) {
    const line = r.pick(input.lines);
    try {
      priced = repriceAfterRemovals({ base: input, original: priced, removals: new Map([[line.lineId, r.int(1, line.qty)]]) }).priced;
    } catch (error) {
      if (error instanceof DomainError && error.code === "CHANGES_TOO_LARGE") return null; // the restaurant has to reject
      throw error;
    }
  }
  return new Books({
    priced: applyCredit(priced, creditThatFits(credit, priced.totalCents)), full: priced.totalCents, fullFee: priced.applicationFeeCents, olderDebt: r.bigint(-300n, 900n),
    billedTo: input.delivery?.billedTo ?? "PLATFORM",
  });
}

describe("property: credits, removed dishes, repayments and refunds in every order", () => {
  it("no cent appears or disappears, at least $1.00 is charged, and the restaurant ends with its full price less its fee", () => {
    let withCredit = 0;
    forAll(3_000, (r) => {
      const b = randomBooks(r);
      if (!b) return;
      if (b.credit > 0n) withCredit++;
      expect(b.captured).toBeGreaterThanOrEqual(b.credit > 0n ? 100n : 1n);
      expect(b.customer + b.restaurant + b.djl).toBe(0n);
      expect(b.restaurant).toBe(b.full - b.fullFee);
      expect(b.fullFee - b.djl).toBe(b.credit); // we pay the credit, exactly
      expect(b.captured + b.credit).toBe(b.full);
    });
    expect(withCredit).toBeGreaterThan(1_000);
  });

  it("refunds the restaurant pays for cost it exactly the refunded price, as without a credit; we pay the credit's part of what was kept", () => {
    forAll(3_000, (r) => {
      const b = randomBooks(r);
      if (!b) return;
      for (let n = r.int(1, 5); n > 0 && b.returned < b.captured; n--) {
        const left = b.captured - b.returned;
        b.refund(r.bool(0.3) ? left : r.bigint(1n, left), "RESTAURANT");
        expect(b.customer + b.restaurant + b.djl).toBe(0n);
        expect(b.restaurant).toBeGreaterThanOrEqual(b.full - b.fullFee - b.bornePrice()); // to the cent
        expect(b.restaurant).toBeLessThanOrEqual(b.full - b.fullFee - b.bornePrice() + 1n);
        expect(b.fullFee - b.djl).toBeLessThanOrEqual(b.credit);
      }
      if (b.returned === b.captured) {
        expect(b.restaurant).toBe(-b.fullFee); // it keeps nothing, and our fee for the order stays ours (04 §7.1)
        expect(b.djl).toBe(b.fullFee);
      }
    });
  });

  it("EC-265: canceled after the charge, our whole fee goes back, also the part that was a repayment, and nobody is out of pocket", () => {
    forAll(2_000, (r) => {
      const b = randomBooks(r);
      if (!b) return;
      b.refund(b.captured, "CANCELED");
      expect([b.customer, b.restaurant, b.djl]).toEqual([0n, 0n, 0n]);
      expect([b.repaidBack, b.coveredBack]).toEqual([b.repaid, b.credit - b.owed]);
    });
  });

  it("our own mistake, in any mix with other refunds: the restaurant is never charged for it", () => {
    forAll(2_000, (r) => {
      const b = randomBooks(r);
      if (!b) return;
      while (b.returned < b.captured) {
        const left = b.captured - b.returned;
        b.refund(r.bool(0.4) ? left : r.bigint(1n, left), r.pick(["PLATFORM", "COURIER", "RESTAURANT", "CUSTOMER"] as const));
        expect(b.customer + b.restaurant + b.djl).toBe(0n);
        expect(b.restaurant).toBeGreaterThanOrEqual(b.full - b.fullFee - b.bornePrice());
        expect(b.feeReturned).toBeLessThanOrEqual(b.fee);
        expect(b.repaidBack).toBeLessThanOrEqual(b.repaid);
        expect(b.coveredBack).toBeLessThanOrEqual(b.credit - b.owed);
      }
    });
  });

  it("dishes refunded one by one never add up to more than the card paid", () => {
    forAll(1_000, (r) => {
      const b = randomBooks(r);
      if (!b || b.credit === 0n) return;
      const half: ChargedParts = { ...b.parts, foodCents: b.parts.foodCents / 2n, taxCents: b.parts.taxCents / 2n };
      const rest: ChargedParts = { foodCents: b.parts.foodCents - half.foodCents, taxCents: b.parts.taxCents - half.taxCents, serviceFeeCents: 0n, deliveryFeeCents: 0n, tipCents: 0n };
      const paid = { capturedCents: b.captured, creditCents: b.credit };
      expect(total(cashShare(half, paid)) + total(cashShare(rest, paid))).toBeLessThanOrEqual(b.captured);
      expect(total(cashShare(b.parts, paid))).toBe(b.captured);
    });
  });
});

describe("golden: refunds of $25.00 of food with a $5.00 credit cost the restaurant what they cost without one (04 §7.1)", () => {
  const booksOf = (i: PriceCartInput, credit: bigint) => {
    const p = priceCart(i);
    return new Books({ priced: applyCredit(p, credit), full: p.totalCents, fullFee: p.applicationFeeCents, olderDebt: 0n, billedTo: i.delivery?.billedTo ?? "PLATFORM" });
  };
  const cases = [["pickup", order(), 113n], ["courier on our account", order(courier("PLATFORM")), 903n], ["courier on the restaurant's account", order(courier("RESTAURANT")), 113n]] as const;
  it.each(cases)("%s: the restaurant's own fault, everything back", (_name, input, fee) => {
    for (const credit of [500n, 0n]) {
      const b = booksOf(input, credit);
      b.refund(b.captured, "RESTAURANT");
      expect([b.restaurant, b.djl]).toEqual([-fee, fee]);
    }
  });
  it.each(cases)("%s: half of it back", (_name, input) => {
    const [withCredit, without] = [booksOf(input, 500n), booksOf(input, 0n)];
    withCredit.refund(withCredit.captured / 2n, "RESTAURANT");
    without.refund(without.captured / 2n, "RESTAURANT");
    expect(withCredit.restaurant).toBe(without.restaurant);
  });
  it.each(cases)("%s: canceled by the restaurant, nobody keeps anything", (_name, input) => {
    const b = booksOf(input, 500n);
    b.refund(b.captured, "CANCELED");
    expect([b.customer, b.restaurant, b.djl]).toEqual([0n, 0n, 0n]);
  });
  it("the courier lost it: on the restaurant's account we give back our $1.13 and no more; on ours we pay all of it", () => {
    const own = booksOf(order(courier("RESTAURANT")), 500n);
    own.refund(own.captured, "COURIER");
    expect([own.restaurant, own.djl]).toEqual([0n, 0n]);
    const ours = booksOf(order(courier("PLATFORM")), 500n);
    ours.refund(ours.captured, "COURIER");
    expect(ours.restaurant).toBe(ours.full - ours.fullFee);
  });
});

it("every dish refunded one by one: the last one carries the cents that rounding left behind", () => {
  forAll(1_000, (r) => {
    const paid = { capturedCents: r.bigint(1_000n, 9_000n), creditCents: r.bigint(1n, 500n) };
    const dish = (): ChargedParts => ({ foodCents: r.bigint(1n, 400n), taxCents: r.bigint(0n, 60n), serviceFeeCents: 0n, deliveryFeeCents: 0n, tipCents: 0n });
    const dishes = Array.from({ length: r.int(1, 8) }, dish);
    const allDishes = dishes.reduce((a, d) => ({ ...a, foodCents: a.foodCents + d.foodCents, taxCents: a.taxCents + d.taxCents }));
    let returnedCents = 0n;
    dishes.forEach((d, i) => { returnedCents += total(cashForDishes(d, paid, i === dishes.length - 1 ? { allDishes, returnedCents } : null)); });
    expect(returnedCents).toBe(total(cashShare(allDishes, paid)));
  });
});
