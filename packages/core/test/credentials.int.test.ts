// M11 lane E: keys restaurants give us are sealed, bound to their row, and erased on revoke.
import { fixedClock } from "@maple/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedProfile } from "../../db/src/seed/profiles.ts";
import { SEED, seedId } from "../../db/src/seed/seedIds.ts";
import { credentialsRing, openCredentials, revokeCredentials, rotateCredentials, sealCredentials } from "../src/credentials/index.ts";
import { inSystemTx } from "../src/payments/index.ts";
import { createTestDb, type TestDb } from "./fixtures/testDb.ts";

const key = credentialsRing("55".repeat(32));
const now = fixedClock("2026-12-16T18:00:00Z").now();
let db: TestDb;
let system: ReturnType<TestDb["poolAs"]>;
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  system = db.poolAs("app_system");
});
afterAll(async () => { await db.dispose(); });

const seal = (secret: Record<string, string>) => inSystemTx(system, (tx) => sealCredentials(tx, key, { storeId: SEED.bobaLab, provider: "UBER_DIRECT", secret, userId: SEED.owner, now }));

describe("provider credentials", () => {
  it("seals, opens, rotates and erases", async () => {
    const { id } = await seal({ clientSecret: "first-secret" });
    const raw = await db.owner.query<{ sealed: Buffer }>("SELECT sealed FROM provider_credentials WHERE id = $1", [id]);
    expect(raw.rows[0]?.sealed.includes("first-secret")).toBe(false);
    await inSystemTx(system, async (tx) => {
      expect(await openCredentials(tx, key, id)).toEqual({ clientSecret: "first-secret" });
      expect(await openCredentials(tx, key, id, { storeId: seedId(2001), provider: "UBER_DIRECT" })).toBeNull();
      expect(await openCredentials(tx, key, id, { storeId: SEED.bobaLab, provider: "SQUARE" })).toBeNull();
      expect(await rotateCredentials(tx, key, id, { clientSecret: "second" }, null, now)).toBe(true);
      expect(await openCredentials(tx, key, id)).toEqual({ clientSecret: "second" });
      await revokeCredentials(tx, id, now);
      expect(await openCredentials(tx, key, id)).toBeNull();
      expect(await rotateCredentials(tx, key, id, { clientSecret: "third" }, null, now)).toBe(false);
    });
    const after = await db.owner.query("SELECT sealed, revoked_at FROM provider_credentials WHERE id = $1", [id]);
    expect(after.rows[0]).toEqual({ sealed: null, revoked_at: now });
  });

  it("a sealed value copied to another row doesn't open", async () => {
    const a = await seal({ v: "a" });
    const b = await seal({ v: "b" });
    await db.owner.query("UPDATE provider_credentials SET sealed = (SELECT sealed FROM provider_credentials WHERE id = $1) WHERE id = $2", [a.id, b.id]);
    await expect(inSystemTx(system, (tx) => openCredentials(tx, key, b.id))).rejects.toThrow("can't be opened");
  });

  it("the restaurant's own database role can't read them", async () => {
    await expect(db.poolAs("app_rw").query("SELECT id FROM provider_credentials")).rejects.toThrow(/permission denied/);
  });
});
