import type { PublicCategory, PublicItem } from "@maple/contracts";
import { describe, expect, it } from "vitest";
import { addsAtOnce, filterCategories, findItem, hasVegetarian, initialsOf, plainLine, startsFrom, waysOf, type Groups } from "./menuModel.ts";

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
  it("the vegetarian filter keeps what the restaurant tagged vegetarian or vegan, alone or with a search", () => {
    const tagged: PublicCategory = { ...category, items: [item({ dietary_tags: ["VEGAN"] }), item({ stable_key: "b", name: "Café glacé", dietary_tags: ["VEGETARIAN"] }), item({ stable_key: "c", name: "Bánh mì", dietary_tags: ["HALAL"] })] };
    expect(hasVegetarian([category])).toBe(false);
    expect(hasVegetarian([tagged])).toBe(true);
    expect(filterCategories([tagged], "", true).flatMap((c) => c.items.map((i) => i.stable_key))).toEqual(["a", "b"]);
    expect(filterCategories([tagged], "cafe", true).flatMap((c) => c.items.map((i) => i.stable_key))).toEqual(["b"]);
    expect(filterCategories([tagged], "banh", true)).toEqual([]);
    expect(filterCategories([category], "", true)).toEqual([]);
  });
  it("finds a dish by its key, and adds a dish without choices as one plain line", () => {
    expect(findItem([category], "b")?.name).toBe("Café glacé");
    expect(findItem([category], "zzz")).toBeNull();
    expect(addsAtOnce(item({}))).toBe(true);
    expect(addsAtOnce(item({ group_keys: ["g"] }))).toBe(false);
    expect(plainLine(item({ stable_key: "b" }))).toEqual({ op: "add", item_key: "b", quantity: 1, options: [] });
  });
  it("makes initials for a restaurant without a logo, and says how it can be ordered from", () => {
    expect([initialsOf("Boba Lab King St"), initialsOf("  phở  "), initialsOf("老王牛肉麵"), initialsOf("")]).toEqual(["BL", "P", "老", ""]);
    expect([waysOf({ accepts_pickup: true, accepts_delivery: true }), waysOf({ accepts_pickup: true, accepts_delivery: false }), waysOf({ accepts_pickup: false, accepts_delivery: true }), waysOf({ accepts_pickup: false, accepts_delivery: false })]).toEqual(["both", "pickup", "delivery", null]);
  });
  it("says 'from' only when a required choice can cost more", () => {
    const sized = item({ group_keys: ["g"] });
    expect(startsFrom(sized, groups(1, [0, 100]))).toBe(true);
    expect(startsFrom(sized, groups(1, [0, 0]))).toBe(false);
    expect(startsFrom(sized, groups(0, [0, 100]))).toBe(false);
  });
});
