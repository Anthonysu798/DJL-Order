// CAT-015: a menu spreadsheet against the real tables (specs/02 §5.2).
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MerchantActor } from "../src/access/index.ts";
import { getMenuDraft, importMenuCsv, publishMenu, readPublicMenu } from "../src/catalog/index.ts";
import { createTestDb, type TestDb } from "./fixtures/testDb.ts";

const seedId = (n: number): string => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const storeId = seedId(101);
const as = (role: "OWNER" | "MANAGER" | "STAFF"): MerchantActor => ({ userId: seedId(8), merchantIds: [seedId(100)], roleFor: () => role });
const HEAD = "category,item_name,description,price,size_options,option_groups,tax_category,allergens,dietary_tags,image_url";
let db: TestDb;
beforeAll(async () => { db = await createTestDb(); await seedProfile(db.owner, "dev"); });
afterAll(async () => { await db.dispose(); });
const deps = () => ({ pool: db.poolAs("app_rw"), clock: fixedClock("2027-01-15T17:00:00Z") });
const upload = (file: string | Uint8Array, role: "MANAGER" | "STAFF" = "MANAGER", id = storeId) =>
  importMenuCsv(deps(), as(role), { storeId: id, read: async () => (typeof file === "string" ? new TextEncoder().encode(file) : file) });
const live = () => readPublicMenu({ pool: db.poolAs("app_rw") }, { slug: "boba-lab-king", now: new Date("2027-01-15T17:00:00Z"), reviewer: false });
const FILE = [HEAD,
  'Noodles 麵,Beef Noodle Soup,"Slow broth, hand-pulled noodles",15.95,Regular | Large +3.00,Spice (1): Mild | Hot; Extras (0-2): Egg +2.00 | Greens +2.50,PREPARED_FOOD,WHEAT_GLUTEN; SOY,,',
  "Noodles 麵,Crème brûlée,,7.50,,Extras (0-2): Egg +2.00 | Greens +2.50,,,VEGETARIAN,",
  "Noodles 麵,Wine,,12,,,ALCOHOL,,,", "Noodles 麵,No price,,,,,,,,"].join("\r\n");

describe("importMenuCsv", () => {
  it("adds the good rows to the draft, lists the bad ones, and changes nothing customers see", async () => {
    const [before, shown] = [await getMenuDraft(deps(), as("MANAGER"), { storeId }), await live()];
    const r = await upload(FILE);
    expect(r).toMatchObject({ added: 2, updated: 0, skipped_rows: 2, row_errors: [
      { line: 4, column: "tax_category", problem: "RESTRICTED_ITEM" }, { line: 5, column: "price", problem: "MISSING" }] });
    expect(r.draft.menu.items).toHaveLength(before.menu.items.length + 2);
    expect(r.draft.changes_count).toBeGreaterThan(0);
    const soup = r.draft.menu.items.find((i) => i.name === "Beef Noodle Soup");
    expect(soup).toMatchObject({ price_cents: 1595, tax_category: "PREPARED_FOOD", allergens: ["WHEAT_GLUTEN", "SOY"], max_qty_per_order: 20 });
    expect(soup?.group_keys.map((k) => r.draft.menu.groups.find((g) => g.stable_key === k)?.name)).toEqual(["Size", "Spice", "Extras"]);
    expect(r.draft.menu.items.find((i) => i.name === "Crème brûlée")).toMatchObject({ allergens: null, group_keys: [soup?.group_keys[2]] });
    expect(await live()).toEqual(shown);
  });
  it("the same file again changes nothing; a new price updates the item under its old key", async () => {
    const before = await getMenuDraft(deps(), as("MANAGER"), { storeId });
    expect(await upload(FILE)).toMatchObject({ added: 0, updated: 2, draft: { content_hash: before.content_hash } });
    const after = await upload(FILE.replace("15.95", "16.95"));
    const key = (d: typeof before) => d.menu.items.find((i) => i.name === "Beef Noodle Soup");
    expect(key(after.draft)).toMatchObject({ stable_key: key(before)?.stable_key, price_cents: 1695 });
  });
  it("goes live only when published", async () => {
    const d = await getMenuDraft(deps(), as("MANAGER"), { storeId });
    expect(d.validation.errors).toEqual([]);
    await publishMenu(deps(), as("OWNER"), { storeId, idempotencyKey: "csv-publish-1", request: { draft_version_id: d.draft_version_id, confirm_price_jumps: [] } });
    expect((await live()).categories.flatMap((c) => c.items).map((i) => i.name)).toContain("Beef Noodle Soup");
  });
  it("a file with no usable row leaves the draft alone", async () => {
    const before = await getMenuDraft(deps(), as("MANAGER"), { storeId });
    expect(await upload(`${HEAD}\nA,B,,free`)).toMatchObject({ added: 0, skipped_rows: 1, draft: { content_hash: before.content_hash } });
  });
  it.each([
    ["CSV_ENCODING", new Uint8Array([0x63, 0xe9, 0x2c])], ["CSV_ENCODING", new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])], ["CSV_EMPTY", ""], ["CSV_MISSING_COLUMNS", "a,b\n1,2"], ["CSV_BROKEN_QUOTES", `${HEAD}\n"x`],
    ["CSV_MENU_TOO_LARGE", [HEAD, ...Array.from({ length: 101 }, (_, i) => `Cat ${i},Item,,1`)].join("\n")],
  ])("refuses a file it can't read: %s", async (reason, file) => {
    await expect(upload(file)).rejects.toMatchObject({ code: "VALIDATION_FAILED", details: { reason } });
  });
  it("is for managers of this store only", async () => {
    await expect(upload(FILE, "STAFF")).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(importMenuCsv(deps(), { ...as("OWNER"), roleFor: () => null }, { storeId: seedId(2001), read: async () => { throw new Error("read too early"); } })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
