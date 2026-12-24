// Store search against real PostGIS (specs/06 §5.1, CAT-004, CAT-009; specs/12 §2 seed stores).
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { searchStores, type Geocoder, type SearchDeps } from "../src/search/index.ts";
import { createTestDb, type TestDb } from "./fixtures/testDb.ts";

const AREAS: Record<string, { lat: number; lng: number; label: string }> = {
  M5T: { lat: 43.65, lng: -79.4, label: "Kensington–Chinatown, Toronto" },
  V6B: { lat: 49.28, lng: -123.12, label: "Downtown Vancouver" },
};
const seen: { lat: number; lng: number }[] = [];
const geocoder: Geocoder = {
  async resolve({ postalCode }) {
    const fsa = postalCode?.slice(0, 3).toUpperCase() ?? "";
    const a = AREAS[fsa];
    return a ? { ...a, postalPrefix: fsa, approximate: true } : null;
  },
  async nearestArea(p) { seen.push(p); return { lat: 43.65, lng: -79.4, label: "Kensington–Chinatown, Toronto", postalPrefix: "M5T", approximate: true }; },
};

let db: TestDb;
let deps: SearchDeps;
// Wednesday 2026-12-16 13:00 Toronto.
const NOON = "2026-12-16T18:00:00Z";
const base = { location: { postal_code: "M5T 2G4" }, fulfillment: "EITHER" as const, page_size: 10 };

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  deps = { pool: db.poolAs("app_rw"), clock: fixedClock(NOON), geocoder };
});
afterAll(async () => { await db.dispose(); });

const slugs = (r: { results: { slug: string }[] }) => r.results.map((x) => x.slug);

describe("searchStores", () => {
  it("returns only orderable LIVE stores: not paused, not closed, not review-only, not pending review", async () => {
    const r = await searchStores(deps, base);
    expect(r.location_resolved).toEqual({ label: "Kensington–Chinatown, Toronto", postal_prefix: "M5T", approximate: true });
    expect(slugs(r)).toEqual(expect.arrayContaining(["pho-linh-spadina", "slice-house-queen", "soldout-sushi"]));
    for (const hidden of ["paused-poutine", "night-owl-closed", "maple-test-kitchen", "unregistered-taco", "cafe-mtl-plateau"]) {
      expect(slugs(r)).not.toContain(hidden);
    }
    expect(r.results.every((x) => x.open_now && x.badges.includes("IN_STORE_PRICES"))).toBe(true);
  });

  it("text query ranks the matching store first and lists matched dishes", async () => {
    const r = await searchStores(deps, { ...base, query: "pho" });
    expect(r.results[0]?.slug).toBe("pho-linh-spadina");
    expect(r.results[0]?.matched_items?.length).toBeGreaterThan(0);
    expect(r.results[0]?.matched_items?.length).toBeLessThanOrEqual(3);
  });

  it("EC-003: 'best noodles' finds the pho shop and its noodle dishes", async () => {
    const r = await searchStores(deps, { ...base, query: "best noodles" });
    expect(slugs(r)).toEqual(["pho-linh-spadina"]);
    expect(r.results[0]?.matched_items?.length).toBeGreaterThan(0);
    expect(slugs(await searchStores(deps, { ...base, query: "面条" }))).toEqual(["pho-linh-spadina"]);
  });

  it("delivery: a courier zone counts only while the store delivers by courier, as when quoting", async () => {
    const offered = async () => slugs(await searchStores(deps, { ...base, fulfillment: "DELIVERY" })).includes("slice-house-queen");
    const mode = (m: string) => db.owner.query("UPDATE stores SET delivery_mode = $1, version = version + 1 WHERE slug = 'slice-house-queen'", [m]);
    expect(await offered()).toBe(true);
    await mode("MERCHANT_DRIVERS");
    expect(await offered()).toBe(false);
    await mode("PLATFORM_COURIER_API");
  });

  it("delivery: a courier zone without a courier company behind it is not offered (M11 §4.6)", async () => {
    const mode = (m: string) => db.owner.query("UPDATE stores SET delivery_mode = $1, version = version + 1 WHERE slug = 'slice-house-queen'", [m]);
    const delivers = async () => slugs(await searchStores(deps, { ...base, fulfillment: "DELIVERY" as const })).includes("slice-house-queen");
    const id = (await db.owner.query<{ id: string }>("SELECT id FROM stores WHERE slug = 'slice-house-queen'")).rows[0]?.id;
    const was = (await db.owner.query<{ delivery_mode: string; accepts_delivery: boolean }>("SELECT delivery_mode, accepts_delivery FROM stores WHERE id = $1", [id])).rows[0];
    await db.owner.query("UPDATE stores SET accepts_delivery = true, version = version + 1 WHERE id = $1", [id]);
    await db.owner.query("INSERT INTO delivery_zones (id, store_id, kind, mode, radius_m) VALUES ('00000000-0000-7000-8000-00000000d001', $1, 'RADIUS', 'PLATFORM_COURIER_API', 8000)", [id]);
    await mode("PLATFORM_COURIER_API");
    expect(await delivers()).toBe(true); // the local mock courier
    await db.owner.query("UPDATE capabilities SET enabled = false WHERE key = 'delivery.mock'");
    expect(await delivers()).toBe(false);
    await db.owner.query(`INSERT INTO courier_accounts (id, store_id, provider, external_customer_id, setup, status, livemode, connected_by, connected_at)
      VALUES ('00000000-0000-7000-8000-00000000d002', $1, 'UBER_DIRECT', 'cust-1', 'PARTNER', 'ACTIVE', false, '00000000-0000-7000-8000-000000000003', now())`, [id]);
    expect(await delivers()).toBe(true);
    // A switch that is off for the province, the city (however it is written) or this store counts, as when quoting (09 §3.1).
    for (const [kind, value] of [["PROVINCE", "ON"], ["CITY", "North York"], ["CITY", "toronto"], ["STORE", String(id)]] as const) {
      await db.owner.query("INSERT INTO capabilities (id, key, scope_kind, scope_value, enabled, reason) VALUES ('00000000-0000-7000-8000-00000000d003', 'delivery.uber_direct', $1, $2, false, 'test')", [kind, value]);
      expect(await delivers(), `${kind} ${value}`).toBe(false);
      await db.owner.query("UPDATE capabilities SET enabled = true, changed_by = '00000000-0000-7000-8000-000000000005' WHERE id = '00000000-0000-7000-8000-00000000d003'");
      expect(await delivers()).toBe(true);
      await db.owner.query("DELETE FROM capabilities WHERE id = '00000000-0000-7000-8000-00000000d003'");
    }
    await db.owner.query("INSERT INTO capabilities (id, key, scope_kind, scope_value, enabled, reason) VALUES ('00000000-0000-7000-8000-00000000d003', 'delivery.uber_direct', 'CITY', 'Ottawa', false, 'test')");
    expect(await delivers()).toBe(true); // somebody else's city
    await db.owner.query("DELETE FROM capabilities WHERE id = '00000000-0000-7000-8000-00000000d003'");
    await db.owner.query("UPDATE courier_accounts SET status = 'SUSPENDED' WHERE store_id = $1", [id]);
    expect(await delivers()).toBe(false);
    await db.owner.query("UPDATE capabilities SET enabled = true WHERE key = 'delivery.mock'");
    await db.owner.query("DELETE FROM courier_accounts WHERE store_id = $1", [id]);
    await db.owner.query("DELETE FROM delivery_zones WHERE id = '00000000-0000-7000-8000-00000000d001'");
    await db.owner.query("UPDATE stores SET accepts_delivery = $2, version = version + 1 WHERE id = $1", [id, was?.accepts_delivery]);
    await mode(was?.delivery_mode ?? "BOTH");
  });

  it("of two equally good restaurants the one that joined directly is first, whichever it is (06 §5.1)", async () => {
    const two = ["pho-linh-spadina", "slice-house-queen"];
    const columns = "location, prep_time_minutes, busy_extra_minutes, rating_avg, rating_count, accepts_delivery, joined_via";
    await db.owner.query(`CREATE TEMP TABLE as_it_was AS SELECT id, ${columns} FROM stores`);
    await db.owner.query(`UPDATE stores SET location = ST_SetSRID(ST_MakePoint(-79.4, 43.65), 4326)::geography, prep_time_minutes = 15, busy_extra_minutes = 0, rating_avg = NULL, rating_count = 0,
      accepts_delivery = false, version = version + 1 WHERE slug = ANY($1)`, [two]);
    const order = async () => slugs(await searchStores(deps, base)).filter((s) => two.includes(s));
    const partner = (slug: string) => db.owner.query("UPDATE stores SET joined_via = CASE WHEN slug = $1 THEN 'PARTNER' ELSE 'DIRECT' END, version = version + 1 WHERE slug = ANY($2)", [slug, two]);
    await partner("pho-linh-spadina");
    expect(await order()).toEqual(["slice-house-queen", "pho-linh-spadina"]);
    await partner("slice-house-queen");
    expect(await order()).toEqual(["pho-linh-spadina", "slice-house-queen"]);
    // Clearly better still wins: a partner's restaurant next door comes before a direct one seven kilometres away.
    await db.owner.query("UPDATE stores SET location = ST_SetSRID(ST_MakePoint(-79.4, 43.713), 4326)::geography, version = version + 1 WHERE slug = 'pho-linh-spadina'");
    expect(await order()).toEqual(["slice-house-queen", "pho-linh-spadina"]);
    await db.owner.query(`UPDATE stores s SET location = w.location, prep_time_minutes = w.prep_time_minutes, busy_extra_minutes = w.busy_extra_minutes, rating_avg = w.rating_avg, rating_count = w.rating_count,
      accepts_delivery = w.accepts_delivery, joined_via = w.joined_via, version = version + 1 FROM as_it_was w WHERE w.id = s.id AND s.slug = ANY($1)`, [two]);
  });

  it("delivery: only stores whose zone covers the point, with merchant-driver fee and ETA", async () => {
    const without = await searchStores(deps, { ...base, fulfillment: "DELIVERY" });
    expect(slugs(without)).not.toContain("pho-linh-spadina"); // own drivers only, and nobody has confirmed their phone (05 §5)
    await db.owner.query(
      `INSERT INTO store_drivers (id, store_id, display_name, phone_e164_enc, phone_hash, status, invited_by, verified_at)
       SELECT gen_random_uuid(), s.id, 'Test Driver', '\\x01', '\\x01', 'ACTIVE', (SELECT id FROM users LIMIT 1), now() FROM stores s WHERE s.slug = 'pho-linh-spadina'`);
    const r = await searchStores(deps, { ...base, fulfillment: "DELIVERY" });
    const pho = r.results.find((x) => x.slug === "pho-linh-spadina");
    expect(pho?.delivery).toEqual({ available: true, eta_min_range: [50, 60], fee_estimate_cents_range: [499, 499] });
    expect(r.results.every((x) => x.delivery.available)).toBe(true);
    const insured = (until: string) => db.owner.query("UPDATE store_permits SET expires_on = $1 WHERE kind = 'DRIVER_INSURANCE' AND store_id = (SELECT id FROM stores WHERE slug = 'pho-linh-spadina')", [until]);
    await insured("2026-12-15"); // EC-245: the day before
    expect(slugs(await searchStores(deps, { ...base, fulfillment: "DELIVERY" }))).not.toContain("pho-linh-spadina");
    expect(slugs(await searchStores(deps, base))).toContain("pho-linh-spadina"); // pickup stays
    await insured("2035-12-31");
  });

  it("reviewers find the test kitchen and no real restaurant", async () => {
    const r = await searchStores(deps, base, { reviewMode: true });
    expect(slugs(r)).toEqual(["maple-test-kitchen"]);
  });

  it("at 03:00 only the overnight store is open — and it closed at 02:00, so ALL_CLOSED", async () => {
    const r = await searchStores(deps, { ...base, open_at: "2026-12-17T08:00:00Z" });
    expect(r.results).toEqual([]);
    expect(r.empty_reason).toBe("ALL_CLOSED");
  });

  it("night owl is found at 23:00", async () => {
    const r = await searchStores(deps, { ...base, open_at: "2026-12-17T04:00:00Z" });
    expect(slugs(r)).toContain("night-owl-closed");
  });

  it("CAT-009: a holiday closure removes the store on that date", async () => {
    await db.owner.query("INSERT INTO store_hours_overrides (id, store_id, date, closed) SELECT gen_random_uuid(), id, '2026-12-25', true FROM stores");
    const r = await searchStores(deps, { ...base, open_at: "2026-12-25T18:00:00Z" });
    expect(r.empty_reason).toBe("ALL_CLOSED");
  });

  it("EC-004: a store opening within the hour is listed, not orderable, with its opening time; earlier it is not listed", async () => {
    await db.owner.query("UPDATE store_hours SET opens_at = '11:00' WHERE store_id = (SELECT id FROM stores WHERE slug = 'pho-linh-spadina')");
    const soon = await searchStores(deps, { ...base, query: "pho", open_at: "2026-12-16T15:40:00Z" }); // 10:40, opens 11:00
    expect(soon.results[0]).toMatchObject({ slug: "pho-linh-spadina", open_now: false, opens_at_local: "11:00", pickup: { available: false }, delivery: { available: false } });
    expect(slugs(await searchStores(deps, { ...base, query: "pho", open_at: "2026-12-16T14:30:00Z" }))).not.toContain("pho-linh-spadina");
  });

  it("EC-008: Chinese and accented French names find the dish", async () => {
    await db.owner.query("SET session_replication_role = replica"); // the live menu is read-only; this stands in for a published translation
    await db.owner.query(`UPDATE menu_items SET name_i18n = '{"zh-Hans":"越南牛肉河粉","fr-CA":"Soupe tonkinoise végé"}' WHERE id =
      (SELECT i.id FROM menu_items i JOIN stores s ON s.active_menu_version_id = i.menu_version_id WHERE s.slug = 'pho-linh-spadina' ORDER BY i.sort LIMIT 1)`);
    await db.owner.query("SET session_replication_role = DEFAULT");
    await db.owner.query("UPDATE stores SET search_doc = NULL, version = version + 1 WHERE slug = 'pho-linh-spadina'");
    for (const query of ["牛肉河粉", "soupe vege", "tonkinoise végé"]) {
      const r = await searchStores(deps, { ...base, query });
      expect(slugs(r), query).toContain("pho-linh-spadina");
      expect(r.results[0]?.matched_items?.length, query).toBeGreaterThan(0);
    }
    expect(slugs(await searchStores(deps, { ...base, query: "%" }))).not.toContain("pho-linh-spadina");
  });

  it("EC-009: a chain shows its two nearest places", async () => {
    await db.owner.query("CREATE TEMP TABLE was AS SELECT id, merchant_id FROM stores");
    await db.owner.query("UPDATE stores SET merchant_id = (SELECT merchant_id FROM stores WHERE slug = 'pho-linh-spadina'), version = version + 1 WHERE status = 'LIVE' AND NOT review_only");
    try {
      const r = await searchStores(deps, base);
      expect(r.results).toHaveLength(2);
    } finally {
      await db.owner.query("UPDATE stores s SET merchant_id = was.merchant_id, version = version + 1 FROM was WHERE was.id = s.id AND was.merchant_id <> s.merchant_id");
    }
  });

  it("explains empty results: nothing nearby vs nothing matching", async () => {
    expect((await searchStores(deps, { ...base, location: { postal_code: "V6B 1A1" } })).empty_reason).toBe("NO_LIVE_STORES_NEARBY");
    expect((await searchStores(deps, { ...base, query: "zzqxv" })).empty_reason).toBe("NO_MATCH");
  });

  it("unknown places ask for a postal code", async () => {
    await expect(searchStores(deps, { ...base, location: { postal_code: "X0A 0H0" } })).rejects.toMatchObject({ code: "LOCATION_NOT_FOUND" });
  });

  it("coarsens a precise point to 2 decimals before use (AGENTS §5)", async () => {
    seen.length = 0;
    await searchStores(deps, { ...base, location: { lat: 43.654321, lng: -79.398765 } });
    expect(seen).toEqual([{ lat: 43.65, lng: -79.4 }]);
  });

  it("pages deterministically with an opaque cursor", async () => {
    const all = slugs(await searchStores(deps, base));
    const p1 = await searchStores(deps, { ...base, page_size: 1 });
    const p2 = await searchStores(deps, { ...base, page_size: 1, cursor: p1.next_cursor });
    expect([...slugs(p1), ...slugs(p2)]).toEqual(all.slice(0, 2));
    await expect(searchStores(deps, { ...base, cursor: "bm9wZQ" })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});
