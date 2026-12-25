// GET /v1/admin/system over HTTP (09 §11a, §12): the answer keeps its contract with the list of running instances in it,
// names the instance that answered, and is 404 for anyone who may not see the page: no staff role, or SUPPORT or FINANCE.
import { adminActorOf, createSystemSampler, SystemHealth, systemHealthRoute } from "@maple/app-api/testkit";
import { createHealthReporter } from "@maple/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { codeOf, openConsole, type Console, type Session } from "./console.fixture.ts";

const PATH = "/v1/admin/system";
let w: Console;
let app: Console["app"];
let ops: Session;
let support: Session;
const sampler = createSystemSampler();
let api: ReturnType<typeof createHealthReporter>;
let worker: ReturnType<typeof createHealthReporter>;
const get = (s: Session | null, path = PATH) => w.call(s, "GET", path, undefined, {}, app);
const setRole = async (email: string, role: string) => { await w.db.owner.query("UPDATE platform_roles SET role = $1 WHERE user_id = $2", [role, await w.userId(email)]); };

beforeAll(async () => {
  w = await openConsole();
  // Two processes on two commits, each writing its own sample with its own login, as they do when they run.
  api = createHealthReporter({ pool: w.db.poolAs("app_rw"), service: "api", version: "abc1234" });
  worker = createHealthReporter({ pool: w.admin.pool, service: "worker", version: "def5678" });
  // The console the tests build has no sampler, so the route is mounted here, behind the same gate as the rest.
  app = w.appWith({}, (a) => systemHealthRoute(a, w.admin, adminActorOf(w.admin, null), { version: "abc1234", system: { ...sampler, instanceId: api.instanceId } }));
  ops = await w.staffSignIn("ops@test.maple");
  support = await w.staffSignIn("support@test.maple");
  api.record(false, 20);
  expect([await api.sample(), await worker.sample()]).toEqual([true, true]);
});
afterAll(async () => {
  api.stop();
  worker.stop();
  sampler.stop();
  await w.dispose();
});

describe("GET /v1/admin/system", () => {
  it("OPS reads this instance's figures and every running instance, in the shape the contract promises", async () => {
    const res = await get(ops);
    expect(res.status, await res.clone().text()).toBe(200);
    const health = SystemHealth.parse(await res.json());
    expect(health.instance_id).toBe(api.instanceId);
    expect(health.fleet.instances.map((i) => [i.service, i.instance_id, i.version, i.status])).toEqual([["api", api.instanceId, "abc1234", "FRESH"], ["worker", worker.instanceId, "def5678", "FRESH"]]);
    expect(health.fleet.instances[0]?.history.map((p) => p.requests)).toEqual([1]);
    expect(health.memory.rss_bytes).toBeGreaterThan(0); // the fields the page had before are still there
    expect(health.database.connections).toBeGreaterThan(0);
  });

  it("holds nothing about a person: no address, no path, no email, no id of a session or a user", async () => {
    const text = await (await get(ops)).text();
    expect(text).not.toMatch(/@|\/v1\/|127\.0\.0\.1|user_id|session|cookie/i);
    expect(text).not.toContain(await w.userId("ops@test.maple"));
  });

  it("answers 404 to a stranger, a customer, and to SUPPORT and FINANCE, the same way as a path that does not exist", async () => {
    const customer = await w.emailSignIn("alice@test.maple");
    const missing = await get(ops, "/v1/admin/no-such-page");
    const expected = [404, "NOT_FOUND"];
    expect([missing.status, await codeOf(missing)]).toEqual(expected);
    for (const who of [null, customer, support]) {
      const res = await get(who);
      expect([res.status, await codeOf(res)]).toEqual(expected);
      expect(await res.text()).not.toContain("fleet");
    }
    await setRole("support@test.maple", "FINANCE");
    try {
      const res = await get(support);
      expect([res.status, await codeOf(res)]).toEqual(expected);
    } finally { await setRole("support@test.maple", "SUPPORT"); }
  });

  it("opens for the same person the moment their role is one that may see it", async () => {
    await setRole("support@test.maple", "ADMIN");
    try { expect((await get(support)).status).toBe(200); } finally { await setRole("support@test.maple", "SUPPORT"); }
  });
});
