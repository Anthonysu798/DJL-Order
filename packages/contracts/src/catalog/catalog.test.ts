// Catalog wire contracts (specs/02 §5.1, §7, §12): strict shapes and bounds.
import { describe, expect, it } from "vitest";
import { AvailabilityRequest, DraftPatchRequest, PublicMenuResponse, PublishRequest } from "./index.ts";

const HASH = "a".repeat(64);
const item = {
  category_key: "tmp:desserts", name: "Mango Pudding", description: null, price_cents: 550, tax_category: "PREPARED_FOOD",
  image_url: null, dietary_tags: [], allergens: null, spice_level: null, max_qty_per_order: 10, group_keys: [], temp_key: "tmp:pudding",
};

describe("DraftPatchRequest", () => {
  it("accepts new entities with temp keys and every operation kind", () => {
    const r = DraftPatchRequest.safeParse({
      expected_hash: HASH,
      operations: [
        { op: "upsert_category", category: { temp_key: "tmp:desserts", name: "Desserts", available_windows: null } },
        { op: "upsert_item", item },
        { op: "upsert_group", group: { name: "Size", min_select: 1, max_select: 1, max_qty_per_option: 1, options: [
          { name: "Medium", price_delta_cents: 0, is_default: true, allergens: null, nested_group_key: null },
        ] } },
        { op: "archive_item", stable_key: "sq:ITEM:ABC123" },
        { op: "reorder", target: "categories", keys: ["0193a5b0-0000-7000-8000-000000000001"] },
        { op: "reorder", target: "items", category_key: "tmp:desserts", keys: ["tmp:pudding"] },
      ],
    });
    expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
  });

  it("rejects unknown keys, both stable_key and temp_key, bad reorder shape, empty and oversized patches", () => {
    const bad = (operations: unknown[]) => DraftPatchRequest.safeParse({ expected_hash: HASH, operations }).success;
    expect(bad([{ op: "upsert_item", item: { ...item, extra: 1 } }])).toBe(false);
    expect(bad([{ op: "upsert_item", item: { ...item, stable_key: "mango-1a2b" } }])).toBe(false);
    expect(bad([{ op: "reorder", target: "items", keys: [] }])).toBe(false);
    expect(bad([{ op: "reorder", target: "categories", category_key: "x", keys: [] }])).toBe(false);
    expect(bad([])).toBe(false);
    expect(bad(Array.from({ length: 201 }, () => ({ op: "archive_item", stable_key: "a" })))).toBe(false);
    expect(DraftPatchRequest.safeParse({ expected_hash: "ABC", operations: [{ op: "archive_item", stable_key: "a" }] }).success).toBe(false);
  });

  it("caps text and keeps integer cents", () => {
    const ok = (over: object) => DraftPatchRequest.safeParse({ expected_hash: HASH, operations: [{ op: "upsert_item", item: { ...item, ...over } }] }).success;
    expect(ok({ name: "x".repeat(121) })).toBe(false);
    expect(ok({ description: "x".repeat(601) })).toBe(false);
    expect(ok({ price_cents: 5.5 })).toBe(false);
    expect(ok({ image_url: "http://insecure.example/x.jpg" })).toBe(false);
    // CAT-016: an uploaded photo is a path of ours, by its exact shape; nothing that only looks like one.
    expect(ok({ image_url: `/v1/menu-images/${"a".repeat(64)}.jpg` })).toBe(true);
    expect(ok({ image_url: `/v1/menu-images/${"a".repeat(63)}.jpg` })).toBe(false);
    expect(ok({ image_url: `/v1/menu-images/${"A".repeat(64)}.jpg` })).toBe(false);
    expect(ok({ image_url: `/v1/menu-images/../${"a".repeat(64)}.jpg` })).toBe(false);
    expect(ok({ image_url: `//evil.example/v1/menu-images/${"a".repeat(64)}.jpg` })).toBe(false);
    expect(ok({ price_cents: 100_001 })).toBe(true); // out of the publish range: reported by validation, field-level
  });
});

describe("PublishRequest / AvailabilityRequest", () => {
  it("defaults confirm_price_jumps to []", () => {
    expect(PublishRequest.parse({ draft_version_id: "0193a5b0-0000-7000-8000-000000000001" }).confirm_price_jumps).toEqual([]);
  });

  it("CAT-004: until is END_OF_DAY, INDEFINITE, an instant with offset, or null", () => {
    for (const until of ["END_OF_DAY", "INDEFINITE", "2027-01-15T23:00:00Z", "2027-01-15T18:00:00-05:00", null]) {
      expect(AvailabilityRequest.safeParse({ kind: "ITEM", stable_key: "salmon_roll", until }).success).toBe(true);
    }
    expect(AvailabilityRequest.safeParse({ kind: "ITEM", stable_key: "salmon_roll", until: "tomorrow" }).success).toBe(false);
    expect(AvailabilityRequest.safeParse({ kind: "COMBO", stable_key: "salmon_roll", until: null }).success).toBe(false);
  });
});

describe("PublicMenuResponse", () => {
  it("CAT-010: allergens are a list or the literal UNKNOWN, never null", () => {
    const shape = PublicMenuResponse.shape.categories.element.shape.items.element.shape.allergens;
    expect(shape.safeParse("UNKNOWN").success).toBe(true);
    expect(shape.safeParse([]).success).toBe(true);
    expect(shape.safeParse(null).success).toBe(false);
  });
});
