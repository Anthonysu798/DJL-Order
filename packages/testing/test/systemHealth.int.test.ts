// System health on real Postgres (09 §11a): OPS and ADMIN read the size of the database, its connections and the work
// waiting in the outbox; nobody else does, and the answer holds counts only.
import { readDatabaseHealth, type AdminActor, type AdminDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { harness, type Harness } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let h: Harness;
let deps: AdminDeps;
const as = (role: AdminActor["role"]): AdminActor => ({ userId: "00000000-0000-7000-8000-000000000005", role, requestId: "req_test", ip: "127.0.0.1", recentAuthAt: h.clock.now() });

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  deps = { ...h.sys, requireMfa: true };
});
afterAll(async () => { await db.dispose(); });

describe("system health (09 §11a)", () => {
  it("OPS and ADMIN read the database figures", async () => {
    for (const role of ["OPS", "ADMIN"] as const) {
      const health = await readDatabaseHealth(deps, as(role));
      expect(health.database.size_bytes).toBeGreaterThan(0);
      expect(health.database.connections).toBeGreaterThan(0);
      expect(health.database.max_connections).toBeGreaterThanOrEqual(health.database.connections);
    }
  });

  it("SUPPORT and FINANCE are refused", async () => {
    for (const role of ["SUPPORT", "FINANCE"] as const) await expect(readDatabaseHealth(deps, as(role))).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
  });

  it("counts only the outbox work that is due, and says how long the oldest has waited", async () => {
    await db.owner.query("DELETE FROM outbox");
    expect((await readDatabaseHealth(deps, as("OPS"))).outbox).toEqual({ pending: 0, oldest_pending_s: null });
    const now = h.clock.now();
    const row = (key: string, at: Date, status: string) => db.owner.query(
      "INSERT INTO outbox (topic, aggregate_id, effect_key, payload, available_at, status) VALUES ('test.topic', gen_random_uuid(), $1, '{}', $2, $3)", [key, at, status]);
    await row("due-old", new Date(now.getTime() - 90_000), "PENDING");
    await row("due-new", new Date(now.getTime() - 5_000), "PENDING");
    await row("later", new Date(now.getTime() + 3_600_000), "PENDING");
    await row("done", new Date(now.getTime() - 600_000), "DONE");
    expect((await readDatabaseHealth(deps, as("ADMIN"))).outbox).toEqual({ pending: 2, oldest_pending_s: 90 });
    await db.owner.query("DELETE FROM outbox");
  });

  it("holds numbers about machines and nothing else", async () => {
    const health = await readDatabaseHealth(deps, as("ADMIN"));
    expect(Object.keys(health).sort()).toEqual(["database", "outbox"]);
    expect(Object.values({ ...health.database, ...health.outbox }).every((v) => v === null || typeof v === "number")).toBe(true);
  });
});
