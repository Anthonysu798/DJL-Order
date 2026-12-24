import { describe, expect, it } from "vitest";
import { fulfillmentScore, proximityScore, qualityScore, rankStores, scoreStore, type RankInput } from "./rank.ts";

const base: RankInput = { storeId: "a", textMatch: null, distanceKm: 1, readyInMinutes: 15, ratingAvg: null, ratingCount: 0, direct: true };

describe("search ranking v2 (06 §5.1)", () => {
  it("weights sum to 1 for a perfect store", () => {
    expect(scoreStore({ ...base, textMatch: 1, distanceKm: 0, readyInMinutes: 0, ratingAvg: 5, ratingCount: 1e9 })).toBeCloseTo(1, 6);
  });

  it("proximity falls to 0 at the pickup radius and never goes negative", () => {
    expect(proximityScore(0)).toBe(1);
    expect(proximityScore(7.5)).toBeCloseTo(0.5);
    expect(proximityScore(40)).toBe(0);
  });

  it("fulfillment: unavailable is 0, slow is at least 0.5", () => {
    expect(fulfillmentScore(null)).toBe(0);
    expect(fulfillmentScore(0)).toBe(1);
    expect(fulfillmentScore(600)).toBe(0.5);
  });

  it("quality: one 5-star rating barely moves a store off the prior", () => {
    expect(qualityScore(null, 0)).toBeCloseTo(0.84);
    expect(qualityScore(5, 1)).toBeLessThan(0.86);
    expect(qualityScore(5, 1000)).toBeGreaterThan(0.99);
  });

  it("text match dominates distance", () => {
    const ranked = rankStores([
      { ...base, storeId: "near-no-match", textMatch: 0.1, distanceKm: 0.2 },
      { ...base, storeId: "far-match", textMatch: 1, distanceKm: 5 },
    ]);
    expect(ranked.map((r) => r.storeId)).toEqual(["far-match", "near-no-match"]);
  });

  it("is deterministic: equal scores order by store id", () => {
    const ranked = rankStores([{ ...base, storeId: "b" }, { ...base, storeId: "a" }, { ...base, storeId: "c" }]);
    expect(ranked.map((r) => r.storeId)).toEqual(["a", "b", "c"]);
  });

  it("M11 §4.8: about equal, the restaurant that joined directly goes first; a clearly better match still wins", () => {
    const partner = { ...base, storeId: "a-partner", direct: false };
    expect(rankStores([partner, { ...base, storeId: "b-direct", distanceKm: 1.5 }]).map((r) => r.storeId)).toEqual(["b-direct", "a-partner"]);
    expect(rankStores([partner, { ...base, storeId: "b-direct", distanceKm: 9 }]).map((r) => r.storeId)).toEqual(["a-partner", "b-direct"]);
    expect(rankStores([{ ...partner, textMatch: 1 }, { ...base, storeId: "b-direct", textMatch: 0.8 }]).map((r) => r.storeId)).toEqual(["a-partner", "b-direct"]);
  });

  it("the order of two restaurants doesn't depend on what else is in the list", () => {
    const list = [0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8].map((km, i) => ({ ...base, storeId: `s${i}`, distanceKm: km, direct: i % 2 === 0 }));
    const all = rankStores(list).map((r) => r.storeId);
    for (const a of list) for (const b of list) {
      if (a.storeId === b.storeId) continue;
      const two = rankStores([a, b]).map((r) => r.storeId);
      expect(all.indexOf(two[0] ?? "")).toBeLessThan(all.indexOf(two[1] ?? ""));
    }
  });
});
