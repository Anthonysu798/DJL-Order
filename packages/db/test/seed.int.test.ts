import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedProfile } from "../src/seed/profiles.ts";
import { SEED, seedId } from "../src/seed/seedIds.ts";
import { asActor, createTestDb, type TestDb } from "./fixtures/testDb.ts";

let db: TestDb;
beforeAll(async () => { db = await createTestDb(); });
afterAll(async () => { await db.dispose(); });

describe("seed profiles (specs/12 §2)", () => {
  it("dev is idempotent and leaves boba-lab-king LIVE with a public menu", async () => {
    for (let run = 0; run < 2; run++) await seedProfile(db.owner, "dev");
    await asActor(db, { kind: "anonymous" }, async (c) => {
      const store = await c.query("SELECT slug, status FROM public_catalog WHERE id = $1", [SEED.bobaLab]);
      expect(store.rows).toEqual([{ slug: "boba-lab-king", status: "LIVE" }]);
      const items = await c.query("SELECT count(*)::int n FROM menu_items WHERE menu_version_id = $1", [SEED.bobaMenu]);
      expect(items.rows[0].n).toBe(3);
    });
    const caps = await db.owner.query("SELECT count(*)::int n FROM capabilities WHERE scope_kind = 'GLOBAL' AND enabled");
    expect(caps.rows[0].n).toBeGreaterThan(10);
  });

  it("creates all nine 12 §2 stores with the stated shapes", async () => {
    const stores = await db.owner.query("SELECT slug, status, province, review_only, order_source FROM stores ORDER BY slug");
    expect(stores.rows.map((r) => r.slug)).toEqual([
      "boba-lab-king", "cafe-mtl-plateau", "maple-test-kitchen", "night-owl-closed", "paused-poutine",
      "pho-linh-spadina", "slice-house-queen", "soldout-sushi", "unregistered-taco"]);
    const by = Object.fromEntries(stores.rows.map((r) => [r.slug, r]));
    expect(by["paused-poutine"].status).toBe("PAUSED");
    expect(by["cafe-mtl-plateau"]).toMatchObject({ province: "QC", status: "DRAFT" });
    expect(by["maple-test-kitchen"].review_only).toBe(true);
    expect(by["slice-house-queen"].order_source).toBe("POS");
    const pho = await db.owner.query(
      `SELECT count(*)::int items, count(DISTINCT category_id)::int cats, count(*) FILTER (WHERE allergens_declared IS NULL)::int unknown
       FROM menu_items WHERE menu_version_id = $1`, [seedId(2002)]);
    expect(pho.rows[0]).toMatchObject({ items: 60, cats: 8 });
    expect(pho.rows[0].unknown).toBeGreaterThan(20);
    const sold = await db.owner.query("SELECT kind, count(*)::int n FROM item_availability GROUP BY kind ORDER BY kind");
    expect(sold.rows).toEqual([{ kind: "ITEM", n: 2 }, { kind: "OPTION", n: 1 }]);
    const nested = await db.owner.query("SELECT count(*)::int n FROM modifier_options WHERE nested_group_id IS NOT NULL");
    expect(nested.rows[0].n).toBe(1);
  });

  it("without staff (staging) nobody gets a role, and no switch or place is opened", async () => {
    const hosted = await createTestDb();
    try {
      await seedProfile(hosted.owner, "review", { staff: false });
      const { rows } = await hosted.owner.query("SELECT (SELECT count(*)::int FROM platform_roles) AS roles, (SELECT count(*)::int FROM capabilities WHERE enabled) AS switches, (SELECT count(*)::int FROM service_areas WHERE status = 'OPEN') AS places, (SELECT count(*)::int FROM stores WHERE review_only) AS kitchens");
      expect(rows).toEqual([{ roles: 0, switches: 0, places: 0, kitchens: 1 }]);
    } finally { await hosted.dispose(); }
  });

  it("maintains stores.search_doc from name, cuisines and menu items (01 §3.2 item 4)", async () => {
    const hit = await db.owner.query(
      "SELECT slug FROM stores WHERE search_doc @@ plainto_tsquery('simple', 'brisket') ORDER BY slug");
    expect(hit.rows.map((r) => r.slug)).toEqual(["pho-linh-spadina"]);
    const cuisine = await db.owner.query("SELECT slug FROM stores WHERE search_doc @@ plainto_tsquery('simple', 'pizza')");
    expect(cuisine.rows.map((r) => r.slug)).toEqual(["slice-house-queen"]);
  });
});
