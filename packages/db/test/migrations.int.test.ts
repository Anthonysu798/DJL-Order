import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadMigrations, MIGRATIONS_DIR, runMigrations } from "../src/migrate/index.ts";
import { createTestDb, type TestDb } from "./fixtures/testDb.ts";

let db: TestDb;
beforeAll(async () => { db = await createTestDb(); });
afterAll(async () => { await db.dispose(); });

describe("migrations", () => {
  it("apply on an empty database and a second run is a no-op", async () => {
    const all = loadMigrations().map((m) => m.version);
    const { rows } = await db.owner.query<{ version: string }>("SELECT version FROM schema_migrations ORDER BY version");
    expect(rows.map((r) => r.version)).toEqual(all);
    const again = await runMigrations(db.owner);
    expect(again.applied).toEqual([]);
    expect(again.skipped).toEqual(all);
  });

  it("refuse to run when an applied file was edited", async () => {
    const dir = mkdtempSync(join(tmpdir(), "maple-mig-"));
    for (const name of readdirSync(MIGRATIONS_DIR)) {
      writeFileSync(join(dir, name), readFileSync(join(MIGRATIONS_DIR, name), "utf8"));
    }
    writeFileSync(join(dir, "0001_identity.sql"), readFileSync(join(dir, "0001_identity.sql"), "utf8") + "\n-- edited\n");
    await expect(runMigrations(db.owner, loadMigrations(dir))).rejects.toThrow(/0001_identity was edited/);
  });

  it("enable row-level security on every application table", async () => {
    const { rows } = await db.owner.query<{ relname: string }>(`
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
        AND c.relname NOT IN ('spatial_ref_sys', 'schema_migrations')`);
    expect(rows.map((r) => r.relname)).toEqual([]);
  });
});
