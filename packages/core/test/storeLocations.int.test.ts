// A restaurant's position (05 §3.2, 0046): the building when it can be found, its postal centre otherwise, and looked up
// again before 30 days.
import type { AddressQuery, GeocodedAddress } from "@maple/adapters";
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import type { Logger } from "@maple/observability";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshStoreLocations } from "../src/onboarding/index.ts";
import { resolveStorePlace } from "../src/onboarding/storePlace.ts";
import { createTestDb, type TestDb } from "./fixtures/testDb.ts";

const STORE = "00000000-0000-7000-8000-000000000101";
const clock = fixedClock("2026-12-22T15:00:00Z");
const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => logger } as unknown as Logger;
let db: TestDb;
beforeAll(async () => { db = await createTestDb(); await seedProfile(db.owner, "dev"); });
afterAll(async () => { await db.dispose(); });

describe("resolveStorePlace", () => {
  const centre = { resolve: async () => ({ lat: 43.64, lng: -79.4, label: "M5V", postalPrefix: "M5V", approximate: true }), nearestArea: async () => null };
  const address = { line1: "350 King St W", city: "Toronto", province: "ON", postalCode: "m5v2b5" };
  const found: GeocodedAddress = { lat: 43.6447, lng: -79.3912, quality: "ROOFTOP", postalCode: "M5V 2B5" };
  it("uses the building", async () => {
    expect(await resolveStorePlace({ geocoder: centre, geocodeAddress: async () => found }, address)).toEqual({
      lat: 43.6447, lng: -79.3912, geocodeQuality: "ROOFTOP", postalCode: "M5V 2B5", timezone: "America/Toronto",
    });
  });
  it.each([
    ["nothing is found", async () => null], ["the lookup fails", async () => { throw new Error("down"); }],
    ["the point is vague", async () => ({ ...found, quality: "APPROXIMATE" as const })], ["it lies in another postal area", async () => ({ ...found, postalCode: "M4Y 1A1" })],
  ])("uses the postal centre, marked approximate, when %s", async (_why, geocodeAddress) => {
    expect(await resolveStorePlace({ geocoder: centre, geocodeAddress }, address)).toMatchObject({ lat: 43.64, geocodeQuality: "APPROXIMATE" });
  });
});

describe("refreshStoreLocations", () => {
  const row = async () => (await db.owner.query<{ lat: number; lng: number; at: Date | null; address_line1: string; postal_code: string; version: number }>(
    "SELECT ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng, located_at AS at, address_line1, postal_code, version FROM stores WHERE id = $1", [STORE])).rows[0];
  const run = (geocodeAddress: (q: AddressQuery) => Promise<GeocodedAddress | null>) => refreshStoreLocations({ pool: db.poolAs("app_system"), clock, logger, geocodeAddress });
  const near = async (dLat: number) => { const s = await row(); return { lat: (s?.lat ?? 0) + dLat, lng: s?.lng ?? 0, quality: "ROOFTOP" as const, postalCode: s?.postal_code ?? "" }; };
  beforeEach(async () => {
    vi.clearAllMocks();
    await db.owner.query("UPDATE stores SET version = version + 1, located_at = $1, geocode_quality = 'APPROXIMATE'", [clock.now()]);
    await db.owner.query("UPDATE stores SET version = version + 1, located_at = $2, geocode_quality = 'ROOFTOP' WHERE id = $1", [STORE, new Date("2026-11-26T00:00:00Z")]);
  });
  it("asks only for stores older than 25 days and saves the fresh point", async () => {
    const before = await row();
    const ask = vi.fn(async () => near(0.0002));
    expect(await run(ask)).toEqual({ checked: 1, changed: 1, failed: 0 });
    expect(ask).toHaveBeenCalledTimes(1);
    const after = await row();
    expect(after?.at).toEqual(clock.now());
    expect(after?.lat).toBeCloseTo((before?.lat ?? 0) + 0.0002, 5);
    expect(await run(ask)).toEqual({ checked: 0, changed: 0, failed: 0 });
  });
  it("keeps the old position, loudly and without the address, when the answer jumps or fails", async () => {
    const before = await row();
    expect(await run(async () => near(0.05))).toEqual({ checked: 1, changed: 0, failed: 1 });
    expect(await run(async () => { throw new Error("down"); })).toEqual({ checked: 1, changed: 0, failed: 1 });
    expect(await row()).toEqual(before);
    expect(logger.error).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain(before?.address_line1);
  });
});
