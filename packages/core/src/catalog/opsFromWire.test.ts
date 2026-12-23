// Wire → domain mapping for draft edits (specs/02 §2 stable keys, §5.1) and issue paths on the wire.
import type { DraftOperation } from "@maple/contracts";
import type { MenuContent } from "@maple/domain";
import { describe, expect, it } from "vitest";
import { newStableKey } from "./menuHash.ts";
import { issueToWire } from "./menuWire.ts";
import { opsFromWire } from "./opsFromWire.ts";

const NOW = new Date("2027-01-15T17:00:00Z");
const empty: MenuContent = { categories: [], items: [], groups: [] };
const newItem = {
  category_key: "tmp:snacks", name: "Crème Brûlée Boba!", description: null, price_cents: 650, tax_category: "BEVERAGE" as const,
  image_url: null, dietary_tags: [], allergens: null, spice_level: null, max_qty_per_order: 10, group_keys: ["tmp:size", "tmp:size"],
};

describe("opsFromWire", () => {
  it("assigns slug keys and category ids, and resolves temp keys used before or after their definition", () => {
    const ops: DraftOperation[] = [
      { op: "upsert_item", item: newItem },
      { op: "upsert_category", category: { temp_key: "tmp:snacks", name: "Snacks", available_windows: null } },
      { op: "upsert_group", group: { temp_key: "tmp:size", name: "Size", min_select: 1, max_select: 1, max_qty_per_option: 1, options: [
        { name: "Large", price_delta_cents: 100, is_default: false, allergens: null, nested_group_key: null },
      ] } },
    ];
    const [item, category, group] = opsFromWire(ops, empty, NOW);
    if (item?.op !== "upsert_item" || category?.op !== "upsert_category" || group?.op !== "upsert_group") throw new Error("shape");
    expect(item.isNew).toBe(true);
    expect(item.item.stableKey).toMatch(/^creme-brulee-boba-[0-9a-f]{4}$/);
    expect(item.item.categoryKey).toBe(category.category.key);
    expect(category.category.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(item.item.groupKeys).toEqual([group.group.stableKey]); // duplicates dropped
    expect(group.group.options[0]).toMatchObject({ sort: 0, priceDeltaCents: 100 });
    expect(group.group.options[0]?.stableKey).toMatch(/^large-[0-9a-f]{4}$/);
  });

  it("unknown or reused temp keys are VALIDATION_FAILED", () => {
    expect(() => opsFromWire([{ op: "archive_item", stable_key: "tmp:ghost" }], empty, NOW)).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
    const twice: DraftOperation[] = [
      { op: "upsert_category", category: { temp_key: "tmp:a", name: "A", available_windows: null } },
      { op: "upsert_category", category: { temp_key: "tmp:a", name: "B", available_windows: null } },
    ];
    expect(() => opsFromWire(twice, empty, NOW)).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
  });

  it("existing keys pass through as edits", () => {
    const [op] = opsFromWire([{ op: "upsert_item", item: { ...newItem, stable_key: "sq:ITEM:AB12", category_key: "c1", group_keys: [] } }], empty, NOW);
    expect(op).toMatchObject({ op: "upsert_item", isNew: false, item: { stableKey: "sq:ITEM:AB12", categoryKey: "c1" } });
  });
});

describe("stable keys and wire paths", () => {
  it("newStableKey never returns a taken key and falls back to 'item' for names without Latin letters", () => {
    const taken = new Set<string>();
    const keys = Array.from({ length: 50 }, () => newStableKey("珍珠奶茶", taken));
    expect(new Set(keys).size).toBe(50);
    expect(keys[0]).toMatch(/^item-[0-9a-f]{4}$/);
  });

  it("issue fields are snake_case outside brackets; bracketed stable keys keep their case", () => {
    expect(issueToWire({ code: "PRICE_OUT_OF_RANGE", stableKey: "size", field: "options[sq:MOD:Ab1].priceDeltaCents", message: "x" }))
      .toEqual({ code: "PRICE_OUT_OF_RANGE", stable_key: "size", field: "options[sq:MOD:Ab1].price_delta_cents" });
    expect(issueToWire({ code: "EMPTY_MENU", message: "x" })).toEqual({ code: "EMPTY_MENU" });
  });
});
