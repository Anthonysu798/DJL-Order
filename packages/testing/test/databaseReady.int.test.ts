// A server takes visitors only on a database that has the migrations it was built with (specs/13 §4).
import { databaseReady } from "@maple/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

let db: TestDb;
beforeAll(async () => { db = await createTestDb(); });
afterAll(async () => { await db.dispose(); });

describe("databaseReady", () => {
  it.each(["app_rw", "app_system"] as const)("says yes to %s on an up-to-date database", async (role) => {
    expect(await databaseReady(db.poolAs(role))()).toBe(true);
  });
  it("says no while a migration is missing", async () => { expect(await databaseReady(db.poolAs("app_rw"), "9999")()).toBe(false); });
  it("says no when the database doesn't answer", async () => {
    expect(await databaseReady({ query: () => Promise.reject(new Error("down")) })()).toBe(false);
  });
  it("tells an app role nothing more than that", async () => {
    await expect(db.poolAs("app_rw").query("SELECT * FROM schema_migrations")).rejects.toThrow(/permission denied/);
  });
});
