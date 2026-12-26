import { describe, expect, it } from "vitest";
import { cardTimes, cuisineImage, feeNote, initialOf } from "./storeCardModel.ts";

const both = { open_now: true, pickup: { available: true, ready_in_min: 15 }, delivery: { available: true, eta_min_range: [35, 60] as [number, number], fee_estimate_cents_range: [299, 499] as [number, number] } };
const pickupOnly = { open_now: true, pickup: { available: true, ready_in_min: 10 }, delivery: { available: false } };
const deliveryOnly = { open_now: true, pickup: { available: false }, delivery: { available: true, eta_min_range: [40, 65] as [number, number] } };

describe("the picture for a restaurant without a photo", () => {
  it("prefers the dish kind to the country", () => {
    expect(cuisineImage(["japanese", "ramen"])).toBe("/shop/categories/ramen.png");
    expect(cuisineImage(["japanese"])).toBe("/shop/categories/sushi.png");
    expect(cuisineImage(["bubble_tea", "taiwanese"])).toBe("/shop/categories/bubble-tea.png");
    expect(cuisineImage(["burgers"])).toBe("/shop/categories/burger.png");
  });
  it("has none for a cuisine without a picture, or a tag it does not know", () => {
    for (const tags of [[], ["seafood"], ["hot_pot", "filipino", "middle_eastern"], ["constructor"], ["../x"]]) expect(cuisineImage(tags), tags.join()).toBeNull();
  });
  it("takes the first letter or digit of the name", () => {
    expect(initialOf("  boba lab")).toBe("B");
    expect(initialOf("“老王”面馆")).toBe("老");
    expect(initialOf("3 Brothers")).toBe("3");
    expect(initialOf("***")).toBe("");
  });
});

describe("what a card says about time", () => {
  it("leads with pickup and mentions delivery when pickup was asked for", () => {
    expect(cardTimes(both, "PICKUP")).toEqual({ chip: { kind: "minutes", minutes: 15 }, extra: { kind: "deliveryEta", low: 35, high: 60 } });
    expect(cardTimes(pickupOnly, "PICKUP")).toEqual({ chip: { kind: "minutes", minutes: 10 }, extra: { kind: "pickupOnly" } });
    expect(cardTimes(deliveryOnly, "PICKUP")).toEqual({ chip: { kind: "deliveryOnly" }, extra: { kind: "deliveryEta", low: 40, high: 65 } });
  });
  it("leads with delivery and its fee when delivery was asked for", () => {
    expect(cardTimes(both, "DELIVERY")).toEqual({ chip: { kind: "range", low: 35, high: 60 }, extra: { kind: "fee", low: 299, high: 499 } });
    expect(cardTimes(deliveryOnly, "DELIVERY")).toEqual({ chip: { kind: "range", low: 40, high: 65 }, extra: null });
    expect(cardTimes(pickupOnly, "DELIVERY")).toEqual({ chip: { kind: "pickupOnly" }, extra: { kind: "pickupIn", minutes: 10 } });
  });
  it("names the way without a time when the search gave none", () => {
    const bare = { open_now: true, pickup: { available: true }, delivery: { available: true } };
    expect(cardTimes(bare, "PICKUP")).toEqual({ chip: { kind: "pickup" }, extra: { kind: "delivery" } });
    expect(cardTimes(bare, "DELIVERY")).toEqual({ chip: { kind: "delivery" }, extra: { kind: "pickup" } });
  });
  it("promises nothing for a closed restaurant, or one that offers neither way", () => {
    expect(cardTimes({ ...both, open_now: false }, "PICKUP")).toEqual({ chip: null, extra: null });
    expect(cardTimes({ open_now: true, pickup: { available: false }, delivery: { available: false } }, "DELIVERY")).toEqual({ chip: null, extra: null });
  });
});

describe("the line about our fee", () => {
  it("states one fee only when every restaurant shown has it", () => {
    expect(feeNote([{ service_fee_cents: 100 }, { service_fee_cents: 100 }])).toEqual({ kind: "flat", cents: 100 });
    expect(feeNote([{ service_fee_cents: 100 }, { service_fee_cents: 0 }])).toEqual({ kind: "upTo", cents: 100 });
    expect(feeNote([{ service_fee_cents: 0 }])).toEqual({ kind: "none" });
    expect(feeNote([])).toBeNull();
  });
});
