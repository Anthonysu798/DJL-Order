// 0019/0020: shared rate-limit windows are reachable only through rate_limit_hit / rate_limit_sweep.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./fixtures/testDb.ts";

let db: TestDb;
beforeAll(async () => { db = await createTestDb(); });
afterAll(async () => { await db.dispose(); });

const hit = async (role: "app_rw" | "app_system", key: string, max: number) => {
  await db.owner.query("BEGIN");
  try {
    await db.owner.query(`SET LOCAL ROLE ${role}`);
    const r = await db.owner.query<{ retry: number | null }>("SELECT rate_limit_hit($1, $2, 60000) AS retry", [key, max]);
    return r.rows[0]?.retry ?? null;
  } finally {
    await db.owner.query("COMMIT");
  }
};

const age = (key: string, by: string) => db.owner.query(`UPDATE rate_limit_windows SET window_start = window_start - interval '${by}' WHERE key = $1`, [key]);

describe("0020 rate_limit_hit", () => {
  it("allows max hits per window, then returns the seconds left, then resets on the database clock", async () => {
    expect(await hit("app_rw", "quote:cart:a", 2)).toBeNull();
    expect(await hit("app_system", "quote:cart:a", 2)).toBeNull();
    const wait = await hit("app_rw", "quote:cart:a", 2);
    expect(wait).toBeGreaterThanOrEqual(59);
    expect(wait).toBeLessThanOrEqual(60);
    expect(await hit("app_rw", "quote:cart:b", 2)).toBeNull();
    await age("quote:cart:a", "61 seconds");
    expect(await hit("app_rw", "quote:cart:a", 2)).toBeNull();
  });

  it("the caller cannot choose the time and the functions do not run as a superuser", async () => {
    await expect(db.owner.query("SELECT rate_limit_hit('k', 1, 60000, now())")).rejects.toThrow(/does not exist/);
    const r = await db.owner.query<{ owner: string; superuser: boolean }>(
      "SELECT r.rolname AS owner, r.rolsuper AS superuser FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner WHERE p.proname = 'rate_limit_hit'");
    expect(r.rows).toEqual([{ owner: "app_ratelimit_owner", superuser: false }]);
  });

  it("rejects bad arguments and keeps the table closed to app roles", async () => {
    await expect(hit("app_rw", "", 2)).rejects.toThrow(/invalid rate limit/);
    for (const role of ["app_rw", "app_system"]) {
      await db.owner.query("BEGIN");
      await db.owner.query(`SET LOCAL ROLE ${role}`);
      await expect(db.owner.query("SELECT count(*) FROM rate_limit_windows")).rejects.toThrow(/permission denied/);
      await db.owner.query("ROLLBACK");
    }
    await db.owner.query("BEGIN");
    await db.owner.query("SET LOCAL ROLE app_rw");
    await expect(db.owner.query("SELECT rate_limit_sweep()")).rejects.toThrow(/permission denied/);
    await db.owner.query("ROLLBACK");
  });

  it("sweep drops windows older than a day", async () => {
    await age("quote:cart:a", "2 days");
    await age("quote:cart:b", "2 days");
    await db.owner.query("BEGIN");
    await db.owner.query("SET LOCAL ROLE app_system");
    const r = await db.owner.query<{ n: number }>("SELECT rate_limit_sweep() AS n");
    await db.owner.query("COMMIT");
    expect(r.rows[0]?.n).toBeGreaterThanOrEqual(2);
  });
});
