// 86 overlay and public menu reads against real Postgres + RLS (specs/02 §4, §6, §12; CAT-004, CAT-010, AT-005, AT-008).
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import type { PublicItem, PublicMenuResponse } from "@maple/contracts";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MerchantActor } from "../src/access/index.ts";
import { listAvailability, readPublicMenu, setItemAvailability } from "../src/catalog/index.ts";
import { createTestDb, type TestDb } from "./fixtures/testDb.ts";

const seedId = (n: number): string => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const STAFF_USER = seedId(4);
const BOBA = { merchant: seedId(100), store: seedId(101) };
const SUSHI = { merchant: seedId(6000), store: seedId(6001) };

let db: TestDb;
let pool: Pool;
const clock = fixedClock("2027-01-15T17:00:00Z"); // Friday 12:00 EST
const deps = () => ({ pool, clock });
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  pool = db.poolAs("app_rw");
});
afterAll(async () => { await db.dispose(); });

const staffOf = (merchant: string, store: string): MerchantActor =>
  ({ userId: STAFF_USER, merchantIds: [merchant], roleFor: (id) => (id === store ? "STAFF" : null) });
const bobaStaff = staffOf(BOBA.merchant, BOBA.store);
const sushiStaff = staffOf(SUSHI.merchant, SUSHI.store);
/** Toronto wall time in January (EST, UTC−5). */
const est = (date: string, hhmm: string) => new Date(Date.parse(`${date}T${hhmm}:00Z`) + 5 * 3_600_000);
const read = (slug: string, now: Date, reviewer = false) => readPublicMenu({ pool }, { slug, now, reviewer });
const items = (m: PublicMenuResponse): PublicItem[] => m.categories.flatMap((c) => c.items);
const itemIn = (m: PublicMenuResponse, key: string): PublicItem | undefined => items(m).find((i) => i.stable_key === key);

describe("86 overlay", () => {
  it("CAT-004: sold out until end of day returns at 04:00 store-local the next day", async () => {
    const r = await setItemAvailability(deps(), bobaStaff, { storeId: BOBA.store, request: { kind: "ITEM", stable_key: "classic_milk_tea", until: "END_OF_DAY" } });
    expect(r.entry).toMatchObject({ kind: "ITEM", stable_key: "classic_milk_tea", unavailable_until: "2027-01-16T09:00:00.000Z", reason: "SOLD_OUT" });
    expect(itemIn(await read("boba-lab-king", est("2027-01-15", "12:01")), "classic_milk_tea")).toMatchObject({ available: false, unavailable_reason: "SOLD_OUT" });
    expect(itemIn(await read("boba-lab-king", est("2027-01-16", "03:59")), "classic_milk_tea")?.available).toBe(false);
    expect(itemIn(await read("boba-lab-king", est("2027-01-16", "04:00")), "classic_milk_tea")).toMatchObject({ available: true, unavailable_reason: null });
    expect((await listAvailability(deps(), bobaStaff, { storeId: BOBA.store })).entries.map((e) => e.stable_key)).toEqual(["classic_milk_tea"]);
  });

  it("CAT-004: null marks the item available again", async () => {
    const r = await setItemAvailability(deps(), bobaStaff, { storeId: BOBA.store, request: { kind: "ITEM", stable_key: "classic_milk_tea", until: null } });
    expect(r.entry).toBeNull();
    expect(itemIn(await read("boba-lab-king", clock.now()), "classic_milk_tea")?.available).toBe(true);
  });

  it("AT-005: an item 86'd until 18:00 is unavailable at 17:59 and available at 18:00 (store timezone)", async () => {
    await setItemAvailability(deps(), sushiStaff, {
      storeId: SUSHI.store, request: { kind: "ITEM", stable_key: "salmon_roll", until: est("2027-01-15", "18:00").toISOString() },
    });
    expect(itemIn(await read("soldout-sushi", est("2027-01-15", "17:59")), "salmon_roll")?.available).toBe(false);
    expect(itemIn(await read("soldout-sushi", est("2027-01-15", "18:00")), "salmon_roll")?.available).toBe(true);
  });

  it("options 86'd indefinitely show available:false (seeded spicy_mayo); items stay orderable", async () => {
    const m = await read("soldout-sushi", clock.now());
    expect(m.groups.find((g) => g.stable_key === "sauce")?.options.map((o) => [o.stable_key, o.available])).toEqual([["spicy_mayo", false], ["eel_sauce", true]]);
    expect(itemIn(m, "tuna_roll")).toMatchObject({ available: false, unavailable_reason: "SOLD_OUT" });
  });

  it("rejects unknown keys (404), past or far-future end times, and other tenants' stores", async () => {
    const put = (stable_key: string, until: string | null, who = bobaStaff, storeId = BOBA.store) =>
      setItemAvailability(deps(), who, { storeId, request: { kind: "ITEM", stable_key, until } });
    await expect(put("no_such_item", "INDEFINITE")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(put("taro_milk_tea", "2027-01-15T16:00:00Z")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(put("taro_milk_tea", "2027-03-15T16:00:00Z")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(put("salmon_roll", "INDEFINITE", bobaStaff, SUSHI.store)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const forged: MerchantActor = { ...bobaStaff, roleFor: () => "OWNER" };
    await expect(put("salmon_roll", "INDEFINITE", forged, SUSHI.store)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("public menu", () => {
  it("CAT-010 / AT-008: NULL allergens read as UNKNOWN with the disclaimer key; declared lists stay lists", async () => {
    const pho = await read("pho-linh-spadina", clock.now());
    expect(pho.allergen_disclaimer).toBe("catalog.allergens.disclaimer");
    expect(items(pho).some((i) => i.allergens === "UNKNOWN")).toBe(true);
    expect(items(pho).every((i) => i.allergens === "UNKNOWN" || Array.isArray(i.allergens))).toBe(true);
    expect(itemIn(await read("boba-lab-king", clock.now()), "taro_milk_tea")?.allergens).toEqual(["MILK"]);
  });

  it("category windows: lunch items are NOT_SERVED_NOW outside 11:00–15:00 store time", async () => {
    const atNoon = await read("pho-linh-spadina", est("2027-01-15", "12:00"));
    const evening = await read("pho-linh-spadina", est("2027-01-15", "18:00"));
    const lunchNoon = atNoon.categories.filter((c) => !c.served_now);
    const lunchEvening = evening.categories.filter((c) => !c.served_now);
    expect(lunchNoon).toEqual([]);
    expect(lunchEvening.length).toBeGreaterThan(0);
    for (const i of lunchEvening.flatMap((c) => c.items)) expect(i).toMatchObject({ available: false, unavailable_reason: "NOT_SERVED_NOW" });
  });

  it("required option groups are flagged; store basics and open_now come from hours", async () => {
    const m = await read("boba-lab-king", est("2027-01-15", "12:00"));
    expect(itemIn(m, "taro_milk_tea")?.has_required_options).toBe(true);
    expect(m.store).toMatchObject({ slug: "boba-lab-king", status: "LIVE", open_now: true, timezone: "America/Toronto" });
    expect((await read("boba-lab-king", est("2027-01-15", "23:00"))).store.open_now).toBe(false);
  });

  it("review_only stores are hidden unless the reader is a reviewer; unknown slugs are NOT_FOUND", async () => {
    await expect(read("maple-test-kitchen", clock.now())).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await read("maple-test-kitchen", clock.now(), true)).store.slug).toBe("maple-test-kitchen");
    await expect(read("boba-lab-king", clock.now(), true)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(read("no-such-store", clock.now())).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("PAUSED stores are readable but not open now", async () => {
    const m = await read("paused-poutine", est("2027-01-15", "12:00"));
    expect(m.store).toMatchObject({ status: "PAUSED", open_now: false });
  });
});

describe("what a direct link says about ordering right now", () => {
  it("EC-005: too close to closing for the kitchen → CLOSING_SOON, never OPEN; after closing it says when it opens", async () => {
    await db.owner.query("UPDATE store_hours SET opens_at = '11:00', closes_at = '22:00' WHERE store_id = $1", [BOBA.store]);
    await db.owner.query("UPDATE stores SET prep_time_minutes = 15, version = version + 1 WHERE id = $1", [BOBA.store]);
    const at = async (hhmm: string) => (await read("boba-lab-king", est("2027-01-15", hhmm))).store;
    expect(await at("21:30")).toMatchObject({ open_now: true, ordering: "OPEN", opens_at: null });
    expect(await at("21:50")).toMatchObject({ open_now: true, ordering: "CLOSING_SOON" });
    expect(await at("22:30")).toMatchObject({ open_now: false, ordering: "CLOSED", opens_at: est("2027-01-16", "11:00").toISOString() });
  });

  it("EC-010: every dish sold out → NOTHING_AVAILABLE", async () => {
    await db.owner.query(`INSERT INTO item_availability (store_id, kind, stable_key, reason)
      SELECT s.id, 'ITEM', i.stable_key, 'SOLD_OUT' FROM stores s JOIN menu_items i ON i.menu_version_id = s.active_menu_version_id WHERE s.id = $1 ON CONFLICT DO NOTHING`, [SUSHI.store]);
    expect((await read("soldout-sushi", clock.now())).store.ordering).toBe("NOTHING_AVAILABLE");
  });
});
