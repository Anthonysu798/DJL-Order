import type { PublicCategory, PublicItem } from "@maple/contracts";
import { describe, expect, it } from "vitest";
import { filterCategories, startsFrom, type Groups } from "./menuModel.ts";

const item = (over: Partial<PublicItem>): PublicItem => ({
  stable_key: "a", name: "Phở bò", description_short: null, description: null, price_cents: 1500, image_url: null, available: true, unavailable_reason: null,
  has_required_options: false, group_keys: [], dietary_tags: [], allergens: "UNKNOWN", spice_level: null, max_qty_per_order: 20, ...over,
});
const category: PublicCategory = { category_id: "00000000-0000-7000-8000-000000000001", name: "Soup", served_now: true, items: [item({}), item({ stable_key: "b", name: "Café glacé" })] };
const groups = (min: number, deltas: readonly number[]): Groups => new Map([["g", {
  stable_key: "g", name: "Size", min_select: min, max_select: 1, max_qty_per_option: 1,
  options: deltas.map((d, i) => ({ stable_key: `o${i}`, name: `O${i}`, price_delta_cents: d, is_default: i === 0, available: true, allergens: "UNKNOWN" as const, nested_group_key: null })),
}]]);

describe("menu model", () => {
  it("finds dishes without accents and drops empty sections", () => {
    expect(filterCategories([category], "cafe").flatMap((c) => c.items.map((i) => i.stable_key))).toEqual(["b"]);
    expect(filterCategories([category], "PHO")).toHaveLength(1);
    expect(filterCategories([category], "pizza")).toEqual([]);
  });
  it("says 'from' only when a required choice can cost more", () => {
    const sized = item({ group_keys: ["g"] });
    expect(startsFrom(sized, groups(1, [0, 100]))).toBe(true);
    expect(startsFrom(sized, groups(1, [0, 0]))).toBe(false);
    expect(startsFrom(sized, groups(0, [0, 100]))).toBe(false);
  });
});
