import { describe, expect, it } from "vitest";
import { CA_2026_12_1 } from "../tax/index.ts";
import { allocateProRata } from "./lines.ts";
import { priceCart } from "./priceCart.ts";
import type { PriceCartInput, PricedLineInput } from "./types.ts";

const line = (lineId: string, unitPriceCents: bigint, qty = 1, extra: Partial<PricedLineInput> = {}): PricedLineInput => ({
  lineId, unitPriceCents, qty, taxCategory: "PREPARED_FOOD", options: [], ...extra,
});
const base = (over: Partial<PriceCartInput>): PriceCartInput => ({
  lines: [], feePolicy: { payer: "CUSTOMER", amountCents: 100n }, taxRules: CA_2026_12_1, province: "ON", fulfillment: "PICKUP", ...over,
});

describe("priceCart golden tests (specs/03 §2)", () => {
  it("04 §3.2 Toronto courier delivery: total 5723, application fee 1203", () => {
    const q = priceCart(base({
      lines: [line("a", 2000n), line("b", 2000n)],
      fulfillment: "DELIVERY",
      delivery: { customerFeeCents: 699n, mode: "PLATFORM_COURIER_API" },
      tip: { amountCents: 300n },
    }));
    expect(q.subtotalCents).toBe(4000n);
    expect(q.foodTaxCents).toBe(520n);
    expect(q.serviceFeeTaxCents).toBe(13n);
    expect(q.deliveryTaxCents).toBe(91n);
    expect(q.totalCents).toBe(5723n);
    expect(q.applicationFeeCents).toBe(1203n);
  });

  it("04 §3.3 the same order on the restaurant's own courier account: total 5723, application fee 113", () => {
    const own = (over: Partial<NonNullable<PriceCartInput["delivery"]>> = {}) => priceCart(base({
      lines: [line("a", 2000n), line("b", 2000n)], fulfillment: "DELIVERY", tip: { amountCents: 300n },
      delivery: { customerFeeCents: 699n, mode: "PLATFORM_COURIER_API", billedTo: "RESTAURANT", ...over },
    }));
    expect(own().totalCents).toBe(5723n); // the customer pays the same either way
    expect(own().applicationFeeCents).toBe(113n); // service fee + its HST; 699 + 91 + 300 stay with the restaurant
    expect(own({ billedTo: "PLATFORM" }).applicationFeeCents).toBe(1203n);
    // What the restaurant pays for is its own cost with the courier company, never ours.
    expect(own({ customerFeeCents: 399n, restaurantSubsidyCents: 300n }).applicationFeeCents).toBe(113n);
  });

  it("06 §1 bubble tea pickup: 1398 + 100 + 195 = 1693 (per-line rounding)", () => {
    const q = priceCart(base({
      lines: [line("tea", 649n, 2, { options: [{ priceDeltaCents: 50n, qty: 1 }] })],
    }));
    expect(q.subtotalCents).toBe(1398n);
    expect(q.taxCents).toBe(195n); // 181.74→182 on food + 13 on the fee; 13% of 1498 would be 194.74
    expect(q.totalCents).toBe(1693n);
    expect(q.applicationFeeCents).toBe(113n);
  });

  it("Quebec: GST and QST each rounded on the same base", () => {
    const q = priceCart(base({ province: "QC", lines: [line("a", 2000n)] }));
    expect(q.foodTaxCents).toBe(300n); // 100 GST + 200 QST (199.5 → 200)
    expect(q.serviceFeeTaxCents).toBe(15n); // 5 + 10 (9.975 → 10)
    expect(q.totalCents).toBe(2415n);
  });

  it("Ontario ≤ $4 food relief taxes food at 5%, fee at 13%", () => {
    const q = priceCart(base({ lines: [line("cookie", 350n)] }));
    expect(q.foodTaxCents).toBe(18n);
    expect(q.serviceFeeTaxCents).toBe(13n);
  });

  it("zero-fee policy", () => {
    const q = priceCart(base({ feePolicy: { payer: "CUSTOMER", amountCents: 0n }, lines: [line("a", 1000n)] }));
    expect(q.totalCents).toBe(1130n);
    expect(q.applicationFeeCents).toBe(0n);
  });

  it("merchant-pays-fee: customer total excludes the fee, application fee includes it", () => {
    const q = priceCart(base({ feePolicy: { payer: "MERCHANT", amountCents: 100n }, lines: [line("a", 1000n)] }));
    expect(q.serviceFeeCents).toBe(0n);
    expect(q.totalCents).toBe(1130n);
    expect(q.applicationFeeCents).toBe(113n);
  });

  it("merchant drivers keep delivery fee and tip", () => {
    const q = priceCart(base({
      lines: [line("a", 2000n)], fulfillment: "DELIVERY",
      delivery: { customerFeeCents: 500n, mode: "MERCHANT_DRIVERS" }, tip: { percent: 15 },
    }));
    expect(q.tipCents).toBe(300n);
    expect(q.applicationFeeCents).toBe(113n);
  });

  it("restaurant-funded delivery subsidy passes through to the platform with its tax", () => {
    const q = priceCart(base({
      lines: [line("a", 4000n)], fulfillment: "DELIVERY",
      delivery: { customerFeeCents: 0n, mode: "PLATFORM_COURIER_API", restaurantSubsidyCents: 699n },
    }));
    expect(q.deliveryFeeCents).toBe(0n);
    expect(q.applicationFeeCents).toBe(113n + 699n + 91n);
  });
});

describe("priceCart guards", () => {
  it("rejects empty carts and bad quantities; EC-031: a free line stays at $0, never below", () => {
    expect(() => priceCart(base({ lines: [] }))).toThrow(/no lines/);
    expect(() => priceCart(base({ lines: [line("a", 100n, 0)] }))).toThrow(/quantity/);
    const free = priceCart(base({ lines: [line("a", 100n, 1, { options: [{ priceDeltaCents: -200n, qty: 1 }] }), line("b", 900n)] }));
    expect(free.subtotalCents).toBe(900n);
    expect(free.lines.map((l) => l.unitCents)).toEqual([0n, 900n]);
  });

  it("rejects tips on pickup and tips above the caps", () => {
    expect(() => priceCart(base({ lines: [line("a", 1000n)], tip: { amountCents: 100n } }))).toThrow(/delivery orders only/);
    const delivery = { fulfillment: "DELIVERY" as const, delivery: { customerFeeCents: 0n, mode: "MERCHANT_DRIVERS" as const } };
    expect(() => priceCart(base({ ...delivery, lines: [line("a", 1000n)], tip: { amountCents: 1001n } }))).toThrow(/Tip exceeds/);
  });

  it("EC-047: rounds percent tips half-up to 10 cents", () => {
    const delivery = { fulfillment: "DELIVERY" as const, delivery: { customerFeeCents: 0n, mode: "MERCHANT_DRIVERS" as const } };
    expect(priceCart(base({ ...delivery, lines: [line("a", 1234n)], tip: { percent: 15 } })).tipCents).toBe(190n); // 185.1 → 190
    expect(priceCart(base({ ...delivery, lines: [line("a", 1230n)], tip: { percent: 15 } })).tipCents).toBe(180n); // 184.5 → 180
  });
});

describe("allocateProRata", () => {
  it("parts always sum to the discount", () => {
    const parts = allocateProRata(100n, [333n, 333n, 334n]);
    expect(parts.reduce((a, b) => a + b, 0n)).toBe(100n);
    expect(parts).toEqual([33n, 33n, 34n]);
  });

  it("refuses a discount larger than the subtotal", () => {
    expect(() => allocateProRata(1001n, [1000n])).toThrow(/exceeds/);
  });
});
