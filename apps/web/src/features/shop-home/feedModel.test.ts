// What the feed derives from the search and the order list: only selections of what the server said.
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CATEGORIES, categoryImage, chipsOn, cuisinesOf, NO_CHIPS, pickQuery, quickPickups, quickRowShown, recentStores, toggleDiet, type PastOrder } from "./feedModel.ts";

const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), "../../../public");

describe("food types", () => {
  it("each has its picture on disk and words the search accepts", () => {
    for (const c of CATEGORIES) {
      expect(existsSync(join(PUBLIC, categoryImage(c.image))), c.image).toBe(true);
      expect(c.query).toMatch(/^[a-z]+(?: [a-z]+)?$/);
    }
    expect(new Set(CATEGORIES.map((c) => c.key)).size).toBe(CATEGORIES.length);
  });

  it("a food type or a cuisine becomes the search words; nothing picked searches for nothing", () => {
    expect(pickQuery(null)).toBe("");
    expect(pickQuery({ kind: "category", key: "bubbleTea" })).toBe("bubble tea");
    expect(pickQuery({ kind: "category", key: "chicken" })).toBe("fried chicken");
    expect(pickQuery({ kind: "cuisine", tag: "middle_eastern" })).toBe("middle eastern");
  });
});

describe("filter chips", () => {
  it("turn on and off, in one fixed order", () => {
    const halal = toggleDiet(NO_CHIPS, "HALAL");
    expect(halal.diets).toEqual(["HALAL"]);
    expect(toggleDiet(halal, "VEGETARIAN").diets).toEqual(["VEGETARIAN", "HALAL"]);
    expect(toggleDiet(halal, "HALAL").diets).toEqual([]);
    expect(chipsOn(NO_CHIPS)).toBe(false);
    expect(chipsOn(halal)).toBe(true);
    expect(chipsOn({ cheap: true, diets: [] })).toBe(true);
  });
});

const store = (open: boolean, pickup: number | undefined, available = true) => ({ open_now: open, pickup: { available, ...(pickup === undefined ? {} : { ready_in_min: pickup }) } });

describe("the rows above the grid", () => {
  it("keeps only open restaurants whose own pickup time is 15 minutes or less", () => {
    const all = [store(true, 10), store(true, 15), store(true, 16), store(false, 5), store(true, undefined), store(true, 5, false)];
    expect(quickPickups(all)).toEqual([all[0], all[1]]);
  });

  it("shows the quick row only as a real selection", () => {
    expect(quickRowShown(1, 10)).toBe(false);
    expect(quickRowShown(3, 3)).toBe(false);
    expect(quickRowShown(2, 3)).toBe(true);
  });

  it("lists each cuisine once, in order, and drops a tag that is not a plain word", () => {
    const tags = cuisinesOf([{ cuisines: ["pizza", "italian"] }, { cuisines: ["italian", "bubble_tea"] }, { cuisines: ["<b>", "Sushi Bar", ""] }]);
    expect(tags).toEqual(["pizza", "italian", "bubble_tea"]);
    expect(cuisinesOf([{ cuisines: ["a_b", "cd", "ef", "gh"] }], 2)).toEqual(["a_b", "cd"]);
  });
});

describe("order again", () => {
  const order = (id: string, slug: string): PastOrder => ({ order_id: id, store_name: slug, store_slug: slug, placed_at: "2026-12-01T00:00:00Z", total_cents: 1000, stage: "COMPLETED", items_summary: "x" }) as PastOrder;

  it("keeps the newest order of each restaurant and none whose restaurant is gone", () => {
    const kept = recentStores([order("1", "pho"), order("2", "unknown"), order("3", "pho"), order("4", "boba")]);
    expect(kept.map((o) => o.order_id)).toEqual(["1", "4"]);
    expect(recentStores([order("1", "a"), order("2", "b"), order("3", "c")], 2)).toHaveLength(2);
  });
});
