// REST: POST /v1/search/stores and GET /v1/stores/{slug}/menu carry a store's cover and logo for the website, and only
// from the hosts in PHOTO_HOSTS. A photo address is data from a restaurant (AGENTS §5): anything else is sent as null.
import { MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

const ORIGIN = "http://localhost:3000";
const OURS = { cover: "https://img.example.ca/stores/pho/cover.jpg", logo: "https://img.example.ca/stores/pho/logo.png" };
/** The part of each answer this test reads; `undefined` would mean the field was not sent at all. */
interface Photos { readonly slug: string; readonly cover_image_url?: string | null; readonly logo_url?: string | null }
let db: TestDb;
type App = ReturnType<typeof buildApp>;
let withHost: App;
let withoutHost: App;

/** The api as it starts with this PHOTO_HOSTS. */
function start(photoHosts: string): App {
  vi.stubEnv("PHOTO_HOSTS", photoHosts);
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(), clock: fixedClock("2026-12-16T18:00:00Z"), // Wednesday 13:00 in Toronto
    sender: { sendSignInCode: async () => undefined },
    payments: new MockPaymentsAdapter(), piiKey: new Uint8Array(32).fill(9), webOrigin: ORIGIN, env: "ci",
  });
  return buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services });
}

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  await db.owner.query("UPDATE stores SET hero_image_url = $1, logo_url = $2, version = version + 1 WHERE slug = 'pho-linh-spadina'", [OURS.cover, OURS.logo]);
  await db.owner.query("UPDATE stores SET hero_image_url = 'https://tracker.example/p.gif?u=1', logo_url = 'javascript:alert(1)', version = version + 1 WHERE slug = 'slice-house-queen'");
  withHost = start(" IMG.example.ca , *.evil.example");
  withoutHost = start("");
});
afterAll(async () => { vi.unstubAllEnvs(); await db.dispose(); });

async function search(app: App) {
  const res = await app.request("/v1/search/stores", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify({ location: { postal_code: "M5T 2G4" }, page_size: 10 }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as { results: Photos[] };
}
async function menu(app: App, slug: string) {
  const res = await app.request(`/v1/stores/${slug}/menu`);
  expect(res.status).toBe(200);
  return (await res.json()) as { store: Photos };
}

describe("store photos over REST", () => {
  it("search: cover_image_url and logo_url are the store's when on our photo host, null otherwise", async () => {
    const by = new Map((await search(withHost)).results.map((r) => [r.slug, r]));
    expect(by.get("pho-linh-spadina")).toMatchObject({ cover_image_url: OURS.cover, logo_url: OURS.logo });
    expect(by.get("slice-house-queen")).toMatchObject({ cover_image_url: null, logo_url: null });
    expect([...by.values()].every((r) => r.cover_image_url !== undefined && r.logo_url !== undefined)).toBe(true);
  });

  it("menu: the store carries the same two fields", async () => {
    expect((await menu(withHost, "pho-linh-spadina")).store).toMatchObject({ cover_image_url: OURS.cover, logo_url: OURS.logo });
    expect((await menu(withHost, "slice-house-queen")).store).toMatchObject({ cover_image_url: null, logo_url: null });
  });

  it("with PHOTO_HOSTS not set every photo is null (fail closed)", async () => {
    const found = await search(withoutHost);
    expect(found.results.length).toBeGreaterThan(0);
    expect(found.results.every((r) => r.cover_image_url === null && r.logo_url === null)).toBe(true);
    expect((await menu(withoutHost, "pho-linh-spadina")).store).toMatchObject({ cover_image_url: null, logo_url: null });
  });
});
