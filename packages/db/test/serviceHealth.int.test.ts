// 0071 (09 §11a): the samples every process writes about itself. The api and the mcp server may add a row and nothing
// else; the worker and the admin services read them; nobody chooses the time of a row or changes one.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./fixtures/testDb.ts";

let db: TestDb;
beforeAll(async () => { db = await createTestDb(); });
afterAll(async () => { await db.dispose(); });

type Role = "app_rw" | "app_system" | "app_catalog_ro";
const COLUMNS = "instance_id, service, version, started_at, interval_s, cpu_pct, load_1m, cores, rss_bytes, heap_used_bytes, heap_limit_bytes, machine_total_bytes, machine_free_bytes, loop_p99_ms, disk_total_bytes, disk_free_bytes, requests, errors, slow";
const VALUES = "now() - interval '1 hour', 60, 3.5, 1.2, 4, 200, 50, 400, 8000, 3000, 21, 1000, 400, 30, 1, 2";
const add = (service = "api", version = "abc1234") => `INSERT INTO service_health (${COLUMNS}) VALUES (gen_random_uuid(), '${service}', '${version}', ${VALUES})`;

/** Runs one statement as `role` and keeps it (the helper in testDb.ts rolls back). */
async function as(role: Role, sql: string): Promise<{ rowCount: number | null; rows: Record<string, unknown>[] }> {
  await db.owner.query("BEGIN");
  try {
    await db.owner.query(`SET LOCAL ROLE ${role}`);
    const r = await db.owner.query(sql);
    await db.owner.query("COMMIT");
    return r;
  } catch (error) {
    await db.owner.query("ROLLBACK");
    throw error;
  }
}

describe("0071 service_health", () => {
  it("the api and mcp login adds a sample and can do nothing else with the table", async () => {
    expect((await as("app_rw", add("api"))).rowCount).toBe(1);
    expect((await as("app_rw", add("mcp"))).rowCount).toBe(1);
    await expect(as("app_rw", add("worker"))).rejects.toThrow(/row-level security/); // a dead worker can't be made to look alive
    for (const sql of ["SELECT count(*) FROM service_health", "SELECT instance_id FROM service_health LIMIT 1", "UPDATE service_health SET requests = 0", "DELETE FROM service_health",
      `${add()} RETURNING instance_id`, "TRUNCATE service_health"]) {
      await expect(as("app_rw", sql), sql).rejects.toThrow(/permission denied/);
    }
  });

  it("the worker and admin login reads and deletes, adds its own sample, and changes none", async () => {
    expect((await as("app_system", add("worker"))).rowCount).toBe(1);
    expect((await as("app_system", "SELECT service FROM service_health ORDER BY service")).rows.map((r) => r["service"])).toEqual(["api", "mcp", "worker"]);
    await expect(as("app_system", "UPDATE service_health SET version = 'fffffff'")).rejects.toThrow(/permission denied/);
    expect((await as("app_system", "DELETE FROM service_health WHERE service = 'mcp'")).rowCount).toBe(1);
  });

  it("the public catalog login reaches nothing", async () => {
    for (const sql of ["SELECT count(*) FROM service_health", add()]) await expect(as("app_catalog_ro", sql), sql).rejects.toThrow(/permission denied/);
  });

  it("nobody chooses when a sample was taken: the database's clock stamps it", async () => {
    const stamped = `INSERT INTO service_health (sampled_at, ${COLUMNS}) VALUES (now() + interval '1 year', gen_random_uuid(), 'api', 'abc1234', ${VALUES})`;
    for (const role of ["app_rw", "app_system"] as const) await expect(as(role, stamped), role).rejects.toThrow(/permission denied/);
    const { rows } = await db.owner.query<{ off: number }>("SELECT max(abs(extract(epoch FROM (clock_timestamp() - sampled_at))))::float8 AS off FROM service_health");
    expect(rows[0]?.off).toBeLessThan(600); // every row so far was written moments ago
  });

  it("refuses anything that is not a figure about a machine", async () => {
    await expect(db.owner.query(add("web"))).rejects.toThrow(/service_health_service_check/);
    for (const version of ["", "abc123", "ABC1234", "abc1234; DROP TABLE users", "alice@example.com"]) await expect(db.owner.query(add("api", version)), version).rejects.toThrow(/service_health_version_check/);
    // Rows of the tests above are still there: each change below would break one of them.
    const bad = (column: string, value: string) => db.owner.query(`UPDATE service_health SET ${column} = ${value}`);
    for (const [column, value] of [["cpu_pct", "'NaN'"], ["cpu_pct", "'Infinity'"], ["cpu_pct", "-1"], ["load_1m", "'NaN'"], ["loop_p99_ms", "'NaN'"], ["cores", "0"], ["interval_s", "0"], ["rss_bytes", "-1"],
      ["errors", "requests + 1"], ["slow", "requests + 1"], ["requests", "-1"], ["disk_free_bytes", "NULL"]] as const) {
      await expect(bad(column, value), `${column} = ${value}`).rejects.toThrow(/check constraint/);
    }
  });

  it("holds no column that could carry a person, an address or a path", async () => {
    const { rows } = await db.owner.query<{ column_name: string; data_type: string }>(
      "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'service_health' ORDER BY ordinal_position");
    expect(rows.filter((r) => !["bigint", "integer", "real", "timestamp with time zone"].includes(r.data_type)).map((r) => [r.column_name, r.data_type]))
      .toEqual([["instance_id", "uuid"], ["service", "text"], ["version", "text"]]); // both texts are held to a fixed shape by a CHECK
  });

  it("row-level security is on, with one policy for each login that has a way in", async () => {
    const { rows } = await db.owner.query<{ policyname: string; roles: string; cmd: string }>(
      "SELECT policyname, roles::text AS roles, cmd FROM pg_policies WHERE tablename = 'service_health' ORDER BY policyname");
    expect(rows).toEqual([{ policyname: "report_only", roles: "{app_rw}", cmd: "INSERT" }, { policyname: "system_all", roles: "{app_system}", cmd: "ALL" }]);
    const rls = await db.owner.query<{ on: boolean }>("SELECT relrowsecurity AS on FROM pg_class WHERE relname = 'service_health'");
    expect(rls.rows[0]?.on).toBe(true);
  });
});
