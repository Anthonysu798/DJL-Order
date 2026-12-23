// Settings → Delivery after go-live (08 §7): who may change it, what is stored, and what customers are then offered.
import { getDeliverySettings, updateDeliverySettings, updateStoreSettings, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

const STORE = "00000000-0000-7000-8000-000000000101";
const MERCHANT = "00000000-0000-7000-8000-000000000100";
const NOW = new Date("2026-12-21T17:00:00Z");
const role = (r: "OWNER" | "MANAGER" | "STAFF"): MerchantActor => ({
  userId: "00000000-0000-7000-8000-000000000003", merchantIds: [MERCHANT], roleFor: (id) => (id === STORE ? r : null),
});
const stranger: MerchantActor = { userId: "00000000-0000-7000-8000-00000000000c", merchantIds: ["00000000-0000-7000-8000-000000002000"], roleFor: () => null };

let db: TestDb;
const deps = () => ({ pool: db.poolAs("app_rw"), clock: { now: () => NOW } });
const own = { mode: "OWN_DRIVERS" as const, radius_m: 4_000, own_driver_fee_cents: 599, own_driver_eta_minutes: 40 };
const activeZones = async () => (await db.owner.query(
  "SELECT mode, radius_m, merchant_delivery_fee_cents::int AS fee FROM delivery_zones WHERE store_id = $1 AND active ORDER BY mode", [STORE])).rows;

beforeAll(async () => { db = await createTestDb(); await seedProfile(db.owner, "dev"); });
afterAll(async () => { await db.dispose(); });

describe("delivery settings after go-live", () => {
  it("a manager reads the current terms; staff can't, and another restaurant gets 404", async () => {
    const s = await getDeliverySettings(deps(), role("MANAGER"), STORE);
    expect(s.delivery).toEqual({ mode: "MAPLE_COURIERS", radius_m: 5_000, own_driver_fee_cents: null, own_driver_eta_minutes: null });
    await expect(getDeliverySettings(deps(), role("STAFF"), STORE)).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(getDeliverySettings(deps(), stranger, STORE)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateDeliverySettings(deps(), stranger, STORE, { expected_version: s.version, delivery: own })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("changing the terms swaps the zones and keeps the old ones switched off", async () => {
    const before = await getDeliverySettings(deps(), role("MANAGER"), STORE);
    const after = await updateDeliverySettings(deps(), role("MANAGER"), STORE, { expected_version: before.version, delivery: { ...own, mode: "BOTH" } });
    expect(after).toMatchObject({ version: before.version + 1, delivery: { ...own, mode: "BOTH" } });
    expect(await activeZones()).toEqual([{ mode: "MERCHANT_DRIVERS", radius_m: 4_000, fee: 599 }, { mode: "PLATFORM_COURIER_API", radius_m: 4_000, fee: null }]);
    const old = await db.owner.query("SELECT count(*)::int AS n FROM delivery_zones WHERE store_id = $1 AND NOT active", [STORE]);
    expect(old.rows[0]).toEqual({ n: 1 });
    await expect(updateDeliverySettings(deps(), role("MANAGER"), STORE, { expected_version: before.version, delivery: own })).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
  });

  it("own drivers need a fee and a time", async () => {
    const { version } = await getDeliverySettings(deps(), role("OWNER"), STORE);
    await expect(updateDeliverySettings(deps(), role("OWNER"), STORE, { expected_version: version, delivery: { ...own, own_driver_fee_cents: null } }))
      .rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("pickup and delivery can't both be off", async () => {
    const off = { mode: "OFF" as const, radius_m: null, own_driver_fee_cents: null, own_driver_eta_minutes: null };
    const { version } = await getDeliverySettings(deps(), role("OWNER"), STORE);
    const pickupOff = await updateStoreSettings(deps(), role("OWNER"), STORE, { expected_version: version, accepts_pickup: false });
    await expect(updateDeliverySettings(deps(), role("OWNER"), STORE, { expected_version: pickupOff.version, delivery: off })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    const pickupOn = await updateStoreSettings(deps(), role("OWNER"), STORE, { expected_version: pickupOff.version, accepts_pickup: true });
    const done = await updateDeliverySettings(deps(), role("OWNER"), STORE, { expected_version: pickupOn.version, delivery: off });
    expect(done.delivery.mode).toBe("OFF");
    expect(await activeZones()).toEqual([]);
    await expect(updateStoreSettings(deps(), role("OWNER"), STORE, { expected_version: done.version, accepts_pickup: false })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});
