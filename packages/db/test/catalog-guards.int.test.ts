// CAT-002: published menu versions and their rows are immutable in the database itself (0012 triggers).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedProfile } from "../src/seed/profiles.ts";
import { SEED } from "../src/seed/seedIds.ts";
import { createTestDb, type TestDb } from "./fixtures/testDb.ts";

let db: TestDb;
beforeAll(async () => { db = await createTestDb(); await seedProfile(db.owner, "review"); });
afterAll(async () => { await db.dispose(); });

async function rejects(sql: string, params: unknown[] = []): Promise<string> {
  await db.owner.query("SAVEPOINT s");
  try {
    await db.owner.query(sql, params);
    return "no error";
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  } finally {
    await db.owner.query("ROLLBACK TO SAVEPOINT s");
  }
}

describe("CAT-002: published versions are immutable", () => {
  it("rejects item, group, option and link changes under a PUBLISHED version with 55000", async () => {
    await db.owner.query("BEGIN");
    try {
      expect(await rejects("UPDATE menu_items SET price_cents = 1 WHERE menu_version_id = $1", [SEED.bobaMenu])).toBe("55000");
      expect(await rejects("DELETE FROM menu_items WHERE menu_version_id = $1", [SEED.bobaMenu])).toBe("55000");
      expect(await rejects("UPDATE modifier_options SET price_delta_cents = 0 WHERE group_id IN (SELECT id FROM modifier_groups WHERE menu_version_id = $1)", [SEED.bobaMenu])).toBe("55000");
      expect(await rejects("DELETE FROM item_modifier_groups WHERE item_id IN (SELECT id FROM menu_items WHERE menu_version_id = $1)", [SEED.bobaMenu])).toBe("55000");
      expect(await rejects("UPDATE menu_versions SET content_hash = '\\x00' WHERE id = $1", [SEED.bobaMenu])).toBe("55000");
      expect(await rejects("UPDATE menu_versions SET status = 'DRAFT' WHERE id = $1", [SEED.bobaMenu])).toBe("55000");
      expect(await rejects("DELETE FROM menu_versions WHERE id = $1", [SEED.bobaMenu])).toBe("55000");
      expect(await rejects("UPDATE menu_versions SET status = 'SUPERSEDED' WHERE id = $1", [SEED.bobaMenu])).toBe("no error");
    } finally {
      await db.owner.query("ROLLBACK");
    }
  });

  it("allows only one DRAFT per store", async () => {
    await db.owner.query("BEGIN");
    try {
      const ins = "INSERT INTO menu_versions (id, store_id, version_no, source, status, content_hash) VALUES (gen_random_uuid(), $1, $2, 'MANUAL', 'DRAFT', '\\x00')";
      expect(await rejects(ins, [SEED.bobaLab, 2])).toBe("no error");
      await db.owner.query(ins, [SEED.bobaLab, 2]);
      expect(await rejects(ins, [SEED.bobaLab, 3])).toBe("23505");
    } finally {
      await db.owner.query("ROLLBACK");
    }
  });
});
