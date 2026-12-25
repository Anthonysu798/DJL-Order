// The list of running instances on real Postgres (09 §11a, 0069): every instance that reported in the last hour is
// listed with its build, one that stopped reporting is marked stale, the history is the last hour, only OPS and ADMIN see
// it (any other role gets the answer of a page that is not there), and the worker forgets samples after a day.
import { FleetHealth } from "@maple/app-api/testkit";
import { createHealthReporter, FLEET_STALE_AFTER_S, readFleetHealth, sweepServiceHealth, type AdminActor, type AdminDeps, type ProcessMeter } from "@maple/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { harness, type Harness } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let h: Harness;
let deps: AdminDeps;
const as = (role: AdminActor["role"]): AdminActor => ({ userId: "00000000-0000-7000-8000-000000000005", role, requestId: "req_test", ip: "127.0.0.1", recentAuthAt: h.clock.now() });
const A = "0190a1b2-0000-7000-8000-00000000000a";
const B = "0190a1b2-0000-7000-8000-00000000000b";
const W = "0190a1b2-0000-7000-8000-00000000000c";

beforeAll(async () => {
  db = await createTestDb();
  h = harness(db);
  deps = { ...h.sys, requireMfa: true };
});
afterAll(async () => { await db.dispose(); });
beforeEach(async () => { await db.owner.query("DELETE FROM service_health"); });

/** One sample taken `ago` before now on the database's clock. Only the table's owner can choose the time. */
const put = (instance: string, ago: string, o: { service?: string; version?: string; requests?: number; errors?: number; cpu?: number; up?: string } = {}) => db.owner.query(
  `INSERT INTO service_health (instance_id, sampled_at, service, version, started_at, interval_s, cpu_pct, load_1m, cores, rss_bytes, heap_used_bytes, heap_limit_bytes, machine_total_bytes,
     machine_free_bytes, loop_p99_ms, disk_total_bytes, disk_free_bytes, requests, errors, slow)
   VALUES ($1, clock_timestamp() - $2::interval, $3, $4, clock_timestamp() - $8::interval, 60, $5, 1.5, 4, 200000000, 50000000, 400000000, 8000000000, 3000000000, 21.5, 1000, 400, $6, $7, 0)`,
  [instance, ago, o.service ?? "api", o.version ?? "abc1234", o.cpu ?? 3.5, o.requests ?? 30, o.errors ?? 0, o.up ?? "3 days"]);
const count = async () => (await db.owner.query<{ n: number }>("SELECT count(*)::int AS n FROM service_health")).rows[0]?.n ?? 0;
const meter: ProcessMeter = {
  read: () => ({ cpu: { process_pct: 12.5, load_1m: 1.25, cores: 4 }, memory: { rss_bytes: 200_000_000, heap_used_bytes: 50_000_000, heap_limit_bytes: 400_000_000, machine_total_bytes: 8_000_000_000, machine_free_bytes: 3_000_000_000 }, event_loop: { p50_ms: 20, p99_ms: 31.5 } }),
  stop: () => undefined,
};

describe("the list of running instances (09 §11a)", () => {
  it("OPS and ADMIN see every instance that reported, by service and newest start, each with the build it runs", async () => {
    await put(A, "20 seconds", { cpu: 9.9, requests: 12, up: "1 hour" });
    await put(A, "80 seconds", { requests: 40, errors: 2, up: "1 hour" });
    await put(B, "30 seconds", { version: "def5678", up: "2 days" }); // a second API instance, on another commit: a deploy half way
    await put(W, "10 seconds", { service: "worker" });
    for (const role of ["OPS", "ADMIN"] as const) {
      const fleet = FleetHealth.parse(await readFleetHealth(deps, as(role))); // the answer keeps its contract
      expect(fleet.stale_after_s).toBe(FLEET_STALE_AFTER_S);
      expect(fleet.instances.map((i) => [i.service, i.instance_id, i.version, i.status])).toEqual([["api", A, "abc1234", "FRESH"], ["api", B, "def5678", "FRESH"], ["worker", W, "abc1234", "FRESH"]]);
      const [a] = fleet.instances;
      expect(a?.history.map((p) => [p.requests, p.errors, p.cpu_pct])).toEqual([[40, 2, 3.5], [12, 0, 9.9]]); // oldest first
      expect(a).toMatchObject({ cpu: { process_pct: 9.9, load_1m: 1.5, cores: 4 }, memory: { rss_bytes: 200_000_000, heap_limit_bytes: 400_000_000, machine_total_bytes: 8_000_000_000 }, event_loop: { p99_ms: 21.5 }, disk: { total_bytes: 1_000, free_bytes: 400 } });
      expect(a?.age_s).toBeGreaterThanOrEqual(20);
      expect(a?.age_s).toBeLessThan(FLEET_STALE_AFTER_S);
    }
  });

  it("an instance that stopped reporting is marked stale by the age of its last sample, after the ones that still report", async () => {
    await put(A, "10 minutes");
    await put(A, "11 minutes");
    await put(B, "5 seconds");
    const { instances } = await readFleetHealth(deps, as("OPS"));
    expect(instances.map((i) => [i.instance_id, i.status])).toEqual([[B, "FRESH"], [A, "STALE"]]);
    const stale = instances[1];
    expect(stale?.age_s).toBeGreaterThanOrEqual(600);
    expect(stale?.age_s).toBeLessThan(700);
    expect(stale?.history).toHaveLength(2); // what it did before it went silent is still there
  });

  it("the history is the last hour, and an instance last heard before that is off the list", async () => {
    await put(A, "5 seconds");
    await put(A, "55 minutes");
    await put(A, "61 minutes");
    await put(A, "3 hours");
    await put(B, "61 minutes");
    await put(W, "23 hours", { service: "worker" });
    const { instances } = await readFleetHealth(deps, as("ADMIN"));
    expect(instances.map((i) => i.instance_id)).toEqual([A]);
    expect(instances[0]?.history).toHaveLength(2);
    expect(await count()).toBe(6); // reading deletes nothing
  });

  it("SUPPORT and FINANCE get the answer of a page that is not there, before the table is read", async () => {
    await put(A, "5 seconds");
    for (const role of ["SUPPORT", "FINANCE"] as const) await expect(readFleetHealth(deps, as(role))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("nothing reporting is an empty list, not an error", async () => {
    expect((await readFleetHealth(deps, as("OPS"))).instances).toEqual([]);
  });

  it("a process writes its own sample with the api's login and with the worker's, stamped by the database", async () => {
    const api = createHealthReporter({ pool: h.deps.pool, service: "api", version: "abc1234", meter, disk: async () => ({ total_bytes: 1_000, free_bytes: 400 }) });
    const worker = createHealthReporter({ pool: h.sys.pool, service: "worker", version: "def5678", meter, disk: async () => null });
    api.record(false, 12);
    api.record(true, 1_500);
    expect([await api.sample(), await worker.sample(), await api.sample()]).toEqual([true, true, true]);
    api.stop();
    worker.stop();
    const { instances } = await readFleetHealth(deps, as("OPS"));
    expect(instances.map((i) => [i.service, i.instance_id, i.version, i.status])).toEqual([["api", api.instanceId, "abc1234", "FRESH"], ["worker", worker.instanceId, "def5678", "FRESH"]]);
    expect(instances[0]?.history.map((p) => [p.requests, p.errors, p.slow])).toEqual([[2, 1, 1], [0, 0, 0]]);
    expect(instances[0]?.cpu.process_pct).toBe(12.5);
    expect(instances[1]?.disk).toBeNull();
    expect(instances[0]?.age_s).toBeLessThan(60);
  });

  it("a write the database refuses is reported once and the process carries on", async () => {
    const failures: unknown[] = [];
    const r = createHealthReporter({ pool: h.deps.pool, service: "api", version: "not a commit", meter, disk: async () => null, onFailure: (e) => failures.push(e) });
    expect([await r.sample(), await r.sample()]).toEqual([false, false]);
    r.stop();
    expect(failures).toHaveLength(1);
    expect(await count()).toBe(0);
  });

  it("the worker forgets samples older than a day and keeps the rest; the api's login cannot delete", async () => {
    await put(A, "25 hours");
    await put(A, "3 days");
    await put(A, "23 hours");
    await put(B, "5 seconds");
    await expect(sweepServiceHealth({ pool: h.deps.pool })).rejects.toThrow(/permission denied/);
    expect(await sweepServiceHealth(h.sys)).toBe(2);
    expect(await sweepServiceHealth(h.sys)).toBe(0);
    expect(await count()).toBe(2);
    expect((await readFleetHealth(deps, as("OPS"))).instances.map((i) => i.instance_id)).toEqual([B]);
  });
});
