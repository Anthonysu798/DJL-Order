import { describe, expect, it } from "vitest";
import { canonicalJson } from "../canonical/index.ts";
import { DomainError } from "../errors.ts";
import { applyCredit, priceCart } from "../pricing/index.ts";
import { forAll } from "../property/index.ts";
import { CA_2026_12_1 } from "../tax/index.ts";
import { buildQuoteBody, courierBilledTo, quoteKind, type QuoteBody } from "./quoteBody.ts";
import { chargeLines, diffQuotes, quoteExpiry } from "./quoteRules.ts";

const NOW = new Date("2026-12-20T18:00:00.000Z");
const src = (lineId: string, name: string, qty: number) => ({ lineId, itemKey: lineId, name, qty, options: [], instructions: null, forPerson: null });

function bubbleTea(tipCents?: bigint, fulfillment: "PICKUP" | "DELIVERY" = "PICKUP"): QuoteBody {
  // 06 §1: two drinks at $6.99 each (1398), per-line HST 91 + 91, fee HST 13.
  const priced = priceCart({
    lines: [{ lineId: "a", unitPriceCents: 699n, qty: 1, taxCategory: "BEVERAGE", options: [] },
      { lineId: "b", unitPriceCents: 699n, qty: 1, taxCategory: "BEVERAGE", options: [] }],
    feePolicy: { payer: "CUSTOMER", amountCents: 100n }, taxRules: CA_2026_12_1, province: "ON", fulfillment,
    ...(fulfillment === "DELIVERY" ? { delivery: { customerFeeCents: 499n, mode: "PLATFORM_COURIER_API" as const } } : {}),
    ...(tipCents === undefined ? {} : { tip: { amountCents: tipCents } }),
  });
  return buildQuoteBody({
    cartId: "c1", cartRevision: 3, storeId: "s1", menuVersionId: "m1", fulfillment, feePolicyId: "f1", serviceFeePayer: "CUSTOMER",
    deliveryQuoteId: fulfillment === "DELIVERY" ? "dq1" : null,
    delivery: fulfillment === "DELIVERY" ? { kind: "FINAL", providerFeeCents: 499n, restaurantSubsidyCents: 0n, feeRangeCents: null } : null,
    lines: [src("a", "Taro Milk Tea", 1), src("b", "Mango Slush", 1)], priced,
    expiresAt: new Date(NOW.getTime() + 15 * 60_000), estimatedReadyAt: null,
  });
}

describe("buildQuoteBody", () => {
  it("06 §1 bubble tea: 1398 + 100 fee + 195 HST = 1693, tax rows aggregated", () => {
    const q = bubbleTea();
    expect(q.total_cents).toBe(1693);
    expect(q.tax_cents).toBe(195);
    expect(q.tax_breakdown).toEqual([{ type: "HST", rate_ppm: 130_000, base_cents: 1498, tax_cents: 195 }]);
    expect(q.application_fee_cents).toBe(113);
  });

  it("M11 §4.6: who the courier bills is written only when it is the restaurant, so earlier hashes stay the same", () => {
    const ours = bubbleTea(undefined, "DELIVERY");
    expect(ours.delivery && "billed_to" in ours.delivery).toBe(false);
    expect(courierBilledTo(ours)).toBe("PLATFORM");
    expect(courierBilledTo(bubbleTea())).toBe("PLATFORM");
    expect(courierBilledTo({ delivery: { kind: "FINAL", provider_fee_cents: 499, restaurant_subsidy_cents: 0, fee_range_cents: null, billed_to: "RESTAURANT" } })).toBe("RESTAURANT");
  });

  it("QUOTE-002: same inputs → byte-identical canonical JSON (hash input)", () => {
    expect(canonicalJson(bubbleTea())).toBe(canonicalJson(bubbleTea()));
    expect(canonicalJson(bubbleTea())).not.toBe(canonicalJson({ ...bubbleTea(), cart_revision: 4 }));
  });
});

describe("chargeLines", () => {
  it("food lines, service fee, taxes and tip add up to the total exactly (04 §4)", () => {
    const q = bubbleTea(200n, "DELIVERY");
    const lines = chargeLines(q);
    expect(lines.map((l) => l.kind)).toEqual(["ITEM", "ITEM", "SERVICE_FEE", "DELIVERY", "TAX", "TIP"]);
    expect(lines.find((l) => l.kind === "TAX")?.label).toBe("HST 13%");
    expect(lines.reduce((n, l) => n + l.unitAmountCents * l.quantity, 0)).toBe(q.total_cents);
  });

  it("labels fractional rates (QST 9.975%) and refuses a tampered total", () => {
    const q = bubbleTea();
    const qc: QuoteBody = { ...q, tax_breakdown: [{ type: "GST", rate_ppm: 50_000, base_cents: 1498, tax_cents: 75 }, { type: "QST", rate_ppm: 99_750, base_cents: 1498, tax_cents: 120 }] };
    expect(chargeLines(qc).filter((l) => l.kind === "TAX").map((l) => l.label)).toEqual(["GST 5%", "QST 9.975%"]);
    try { chargeLines({ ...q, total_cents: q.total_cents + 1 }); throw new Error("expected"); } catch (e) {
      expect(e instanceof DomainError && e.code).toBe("LINE_ITEMS_MISMATCH");
    }
  });

  it("discounted lines are charged once at their net amount", () => {
    const q = bubbleTea();
    const first = q.lines[0];
    if (!first) throw new Error("no line");
    const discounted: QuoteBody = { ...q, lines: [{ ...first, qty: 3, subtotal_cents: 2097, discount_cents: 97 }], subtotal_cents: 2097, discount_cents: 97,
      total_cents: 2097 - 97 + q.service_fee_cents + q.tax_cents };
    expect(chargeLines(discounted)[0]).toMatchObject({ unitAmountCents: 2000, quantity: 1 });
  });
});

describe("quoteExpiry (QUOTE-003)", () => {
  it("EC-043: takes the earliest of +15 min, delivery quote expiry and close minus prep", () => {
    expect(quoteExpiry({ now: NOW, closesAt: null, prepMinutes: 15, deliveryQuoteExpiresAt: null }).expiresAt.toISOString()).toBe("2026-12-20T18:15:00.000Z");
    expect(quoteExpiry({ now: NOW, closesAt: new Date("2026-12-20T18:25:00Z"), prepMinutes: 15, deliveryQuoteExpiresAt: null }).expiresAt.toISOString()).toBe("2026-12-20T18:10:00.000Z");
    expect(quoteExpiry({ now: NOW, closesAt: null, prepMinutes: 15, deliveryQuoteExpiresAt: new Date("2026-12-20T18:05:00Z") }).expiresAt.toISOString()).toBe("2026-12-20T18:05:00.000Z");
  });

  it("flags closing soon when the kitchen cannot finish before close", () => {
    expect(quoteExpiry({ now: NOW, closesAt: new Date("2026-12-20T18:10:00Z"), prepMinutes: 15, deliveryQuoteExpiresAt: null }).closingSoon).toBe(true);
  });
});

describe("diffQuotes (QUOTE-007)", () => {
  it("reports the changed fields and whether the total went up", () => {
    const before = bubbleTea(0n, "DELIVERY");
    const after = bubbleTea(300n, "DELIVERY");
    expect(diffQuotes(before, after)).toEqual({ changed: true, increased: true, totalBeforeCents: before.total_cents, totalAfterCents: after.total_cents, fields: ["tip"] });
    expect(diffQuotes(before, before)).toMatchObject({ changed: false, increased: false, fields: [] });
    expect(diffQuotes(after, before).increased).toBe(false);
  });
});

describe("delivery parts of the quote body (05 §3.4, 06 §5.7)", () => {
  it("pickup bodies carry no delivery key (pickup hashes unchanged); delivery bodies do", () => {
    expect("delivery" in bubbleTea()).toBe(false);
    expect(quoteKind(bubbleTea())).toBe("FINAL");
    expect(bubbleTea(0n, "DELIVERY").delivery).toEqual({ kind: "FINAL", provider_fee_cents: 499, restaurant_subsidy_cents: 0, fee_range_cents: null });
  });
  it("refuses a delivery body without its delivery quote, and a pickup body with one", () => {
    const priced = priceCart({
      lines: [{ lineId: "a", unitPriceCents: 699n, qty: 1, taxCategory: "BEVERAGE", options: [] }],
      feePolicy: { payer: "CUSTOMER", amountCents: 100n }, taxRules: CA_2026_12_1, province: "ON", fulfillment: "PICKUP",
    });
    const base = {
      cartId: "c1", cartRevision: 1, storeId: "s1", menuVersionId: "m1", feePolicyId: "f1", serviceFeePayer: "CUSTOMER" as const,
      lines: [src("a", "Taro Milk Tea", 1)], priced, expiresAt: NOW, estimatedReadyAt: null,
    };
    expect(() => buildQuoteBody({ ...base, fulfillment: "PICKUP", deliveryQuoteId: "dq1" })).toThrow();
    expect(() => buildQuoteBody({ ...base, fulfillment: "DELIVERY", deliveryQuoteId: null })).toThrow();
  });
});

describe("a DJL Order credit on a price (M11 §4.3)", () => {
  const withCredit = (cents: bigint) => {
    const priced = applyCredit(priceCart({
      lines: [{ lineId: "a", unitPriceCents: 1250n, qty: 2, taxCategory: "PREPARED_FOOD", options: [] }],
      feePolicy: { payer: "CUSTOMER", amountCents: 100n }, taxRules: CA_2026_12_1, province: "ON", fulfillment: "PICKUP",
    }), cents);
    return buildQuoteBody({
      cartId: "c1", cartRevision: 1, storeId: "s1", menuVersionId: "m1", fulfillment: "PICKUP", feePolicyId: "f1", serviceFeePayer: "CUSTOMER", deliveryQuoteId: null,
      lines: [src("a", "Hot Pot", 2)], priced, expiresAt: new Date(NOW.getTime() + 60_000), estimatedReadyAt: null,
    });
  };
  it("is in the body only when there is one, so older hashes stay as they were", () => {
    expect(Object.keys(withCredit(0n)).filter((k) => k.startsWith("credit"))).toEqual([]);
    expect(withCredit(500n)).toMatchObject({ subtotal_cents: 2500, tax_cents: 338, total_cents: 2438, credit_cents: 500, credit_owed_cents: 387, application_fee_cents: 0 });
    expect(diffQuotes(withCredit(500n), withCredit(0n))).toMatchObject({ increased: true, fields: ["credit"] });
  });
  it("comes off every charge line in proportion, never negative, and the lines still add up to the total", () => {
    const lines = chargeLines(withCredit(500n));
    expect(lines.map((l) => [l.kind, l.unitAmountCents, l.quantity])).toEqual([["ITEM", 2075, 1], ["SERVICE_FEE", 83, 1], ["TAX", 280, 1]]);
    expect(lines[0]?.label).toBe("Hot Pot × 2");
    forAll(300, (r) => {
      const body = withCredit(r.bigint(1n, 500n));
      expect(chargeLines(body).every((l) => l.unitAmountCents > 0)).toBe(true); // chargeLines itself refuses a wrong sum
    });
  });
});
