// Store photos on search and the public menu, read as the anonymous role from real Postgres (stores, public_catalog).
// The website gets them only from our photo hosts; without hosts (MCP) the answers are what they were before.
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readPublicMenu } from "../src/catalog/index.ts";
import { searchStores, type Geocoder, type SearchDeps } from "../src/search/index.ts";
import { createTestDb, type TestDb } from "./fixtures/testDb.ts";

const HERE = { lat: 43.65, lng: -79.4, label: "Kensington–Chinatown, Toronto", postalPrefix: "M5T", approximate: true };
const geocoder: Geocoder = { async resolve() { return HERE; }, async nearestArea() { return HERE; } };
const NOON = "2026-12-16T18:00:00Z"; // Wednesday 13:00 in Toronto
const HOSTS = ["img.example.ca"];
const OURS = { cover: "https://img.example.ca/stores/pho/cover.jpg", logo: "https://img.example.ca/stores/pho/logo.png" };
const base = { location: { postal_code: "M5T 2G4" }, fulfillment: "EITHER" as const, page_size: 10 };

let db: TestDb;
let deps: SearchDeps;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  await db.owner.query("UPDATE stores SET hero_image_url = $1, logo_url = $2, version = version + 1 WHERE slug = 'pho-linh-spadina'", [OURS.cover, OURS.logo]);
  await db.owner.query("UPDATE stores SET hero_image_url = 'https://tracker.example/p.gif?u=1', logo_url = 'javascript:alert(1)', version = version + 1 WHERE slug = 'slice-house-queen'");
  deps = { pool: db.poolAs("app_rw"), clock: fixedClock(NOON), geocoder };
});
afterAll(async () => { await db.dispose(); });

/** The same object without the two photo fields. */
function withoutPhotos<T extends object>(o: T): Omit<T, "cover_image_url" | "logo_url"> {
  const rest: Record<string, unknown> = { ...o };
  delete rest.cover_image_url;
  delete rest.logo_url;
  return rest as Omit<T, "cover_image_url" | "logo_url">;
}

const menu = (slug: string, photoHosts?: readonly string[]) =>
  readPublicMenu(deps, { slug, now: new Date(NOON), reviewer: false, ...(photoHosts ? { photoHosts } : {}) });

describe("store photos in search", () => {
  it("with photo hosts: a result carries its photos when they are on our host, null otherwise", async () => {
    const r = await searchStores(deps, base, { photoHosts: HOSTS });
    const by = new Map(r.results.map((x) => [x.slug, x]));
    expect(by.get("pho-linh-spadina")).toMatchObject({ cover_image_url: OURS.cover, logo_url: OURS.logo });
    expect(by.get("slice-house-queen")).toMatchObject({ cover_image_url: null, logo_url: null }); // another host; not https
    expect(by.get("soldout-sushi")).toMatchObject({ cover_image_url: null, logo_url: null }); // none stored
  });

  it("with no host allowed every photo is null (fail closed)", async () => {
    const r = await searchStores(deps, base, { photoHosts: [] });
    expect(r.results.length).toBeGreaterThan(0);
    expect(r.results.every((x) => x.cover_image_url === null && x.logo_url === null)).toBe(true);
  });

  it("without photo hosts (MCP) the fields are absent and nothing else differs", async () => {
    const plain = await searchStores(deps, base);
    expect(plain.results.some((x) => "cover_image_url" in x || "logo_url" in x)).toBe(false);
    const web = await searchStores(deps, base, { photoHosts: HOSTS });
    expect(web.results.map(withoutPhotos)).toEqual(plain.results);
  });

  it("nearby_open carries them too", async () => {
    const r = await searchStores(deps, { ...base, query: "zzzznomatch" }, { photoHosts: HOSTS });
    expect(r.empty_reason).toBe("NO_MATCH");
    expect(r.nearby_open?.length).toBeGreaterThan(0);
    expect(r.nearby_open?.every((x) => "cover_image_url" in x && "logo_url" in x)).toBe(true);
  });
});

describe("store photos on the public menu", () => {
  it("with photo hosts: the store carries its photos when they are on our host, null otherwise", async () => {
    expect((await menu("pho-linh-spadina", HOSTS)).store).toMatchObject({ cover_image_url: OURS.cover, logo_url: OURS.logo });
    expect((await menu("slice-house-queen", HOSTS)).store).toMatchObject({ cover_image_url: null, logo_url: null });
    expect((await menu("pho-linh-spadina", [])).store).toMatchObject({ cover_image_url: null, logo_url: null });
  });

  it("without photo hosts (MCP, reorder) the store has no photo fields and the menu is otherwise the same", async () => {
    const plain = await menu("pho-linh-spadina");
    expect("cover_image_url" in plain.store || "logo_url" in plain.store).toBe(false);
    const web = await menu("pho-linh-spadina", HOSTS);
    expect({ ...web, store: withoutPhotos(web.store) }).toEqual(plain); // the seed has no dish photos, so the dishes are equal too
  });
});
