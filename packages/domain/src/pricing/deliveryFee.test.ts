import { describe, expect, it } from "vitest";
import { CA_2026_12_1 } from "../tax/index.ts";
import { absorbDrift, customerDeliveryFee, estimateRange, zoneRange, type PriceBand } from "./deliveryFee.ts";
import { priceCart } from "./priceCart.ts";

const BANDS: PriceBand[] = [
  { minKm: 0, maxKm: 5, lowCents: 689n, highCents: 889n },
  { minKm: 5, maxKm: 10, lowCents: 896n, highCents: 1096n },
  { minKm: 10, maxKm: 15, lowCents: 1103n, highCents: 1303n },
];

describe("customer delivery fee (05 §3.4)", () => {
  it("no subsidy: the customer pays the provider fee", () => {
    expect(customerDeliveryFee({ providerFeeCents: 699n, subsidyCapCents: 0n, freeThresholdCents: null, foodAfterDiscountCents: 2000n }))
      .toEqual({ customerFeeCents: 699n, restaurantSubsidyCents: 0n });
  });
  it("subsidy is capped by the provider fee and paid by the restaurant", () => {
    expect(customerDeliveryFee({ providerFeeCents: 699n, subsidyCapCents: 300n, freeThresholdCents: null, foodAfterDiscountCents: 2000n }))
      .toEqual({ customerFeeCents: 399n, restaurantSubsidyCents: 300n });
    expect(customerDeliveryFee({ providerFeeCents: 699n, subsidyCapCents: 2000n, freeThresholdCents: null, foodAfterDiscountCents: 2000n }))
      .toEqual({ customerFeeCents: 0n, restaurantSubsidyCents: 699n });
  });
  it("free delivery at or above the threshold, not below", () => {
    expect(customerDeliveryFee({ providerFeeCents: 899n, subsidyCapCents: 0n, freeThresholdCents: 3000n, foodAfterDiscountCents: 3000n }).customerFeeCents).toBe(0n);
    expect(customerDeliveryFee({ providerFeeCents: 899n, subsidyCapCents: 0n, freeThresholdCents: 3000n, foodAfterDiscountCents: 2999n }).customerFeeCents).toBe(899n);
  });
  it("golden: subsidised courier order — customer total and application fee to the cent", () => {
    const fee = customerDeliveryFee({ providerFeeCents: 699n, subsidyCapCents: 300n, freeThresholdCents: null, foodAfterDiscountCents: 2000n });
    const q = priceCart({
      lines: [{ lineId: "a", unitPriceCents: 2000n, qty: 1, taxCategory: "PREPARED_FOOD", options: [] }],
      feePolicy: { payer: "CUSTOMER", amountCents: 100n }, taxRules: CA_2026_12_1, province: "ON", fulfillment: "DELIVERY",
      delivery: { customerFeeCents: fee.customerFeeCents, mode: "PLATFORM_COURIER_API", restaurantSubsidyCents: fee.restaurantSubsidyCents },
    });
    // 2000 + 260 food HST + 100 + 13 + 399 + 52 delivery HST = 2824; app fee 113 + 399 + 52 + 300 + 39 = 903
    expect(q.totalCents).toBe(2824n);
    expect(q.applicationFeeCents).toBe(903n);
  });
});

describe("estimate ranges (05 §3.3)", () => {
  it("picks the band by distance; the last band includes its edge; outside → null", () => {
    expect(estimateRange(BANDS, 0)).toEqual({ lowCents: 689n, highCents: 889n });
    expect(estimateRange(BANDS, 5)).toEqual({ lowCents: 896n, highCents: 1096n });
    expect(estimateRange(BANDS, 15)).toEqual({ lowCents: 1103n, highCents: 1303n });
    expect(estimateRange(BANDS, 15.1)).toBeNull();
    expect(() => estimateRange(BANDS, -1)).toThrow();
  });
  it("zone range spans every band the zone reaches", () => {
    expect(zoneRange(BANDS, 5)).toEqual({ lowCents: 689n, highCents: 889n });
    expect(zoneRange(BANDS, 8)).toEqual({ lowCents: 689n, highCents: 1096n });
    expect(zoneRange([], 5)).toBeNull();
  });
});

describe("price drift at dispatch (EC-121, DLV-011/012)", () => {
  it("absorbs up to $1.00, refuses more, never charges a decrease", () => {
    expect(absorbDrift(699n, 780n)).toEqual({ ok: true, absorbedCents: 81n });
    expect(absorbDrift(699n, 799n)).toEqual({ ok: true, absorbedCents: 100n });
    expect(absorbDrift(699n, 800n)).toEqual({ ok: false, riseCents: 101n });
    expect(absorbDrift(699n, 650n)).toEqual({ ok: true, absorbedCents: 0n });
  });
  it("M11 §4.6: a rise the restaurant agreed to books, anything above it asks again", () => {
    expect(absorbDrift(699n, 949n, 250n)).toEqual({ ok: true, absorbedCents: 250n });
    expect(absorbDrift(699n, 950n, 250n)).toEqual({ ok: false, riseCents: 251n });
    expect(absorbDrift(699n, 799n, 50n)).toEqual({ ok: true, absorbedCents: 100n }); // $1.00 needs no question
  });
});
