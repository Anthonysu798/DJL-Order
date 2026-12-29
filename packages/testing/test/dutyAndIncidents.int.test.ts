// The person on duty hears of urgent problems (13 §6.3), the worker's silence can be seen from outside, and privacy incidents are
// recorded the way the law asks (10 §5, OPS-R11).
import { MemoryNotifier } from "@maple/adapters";
import { buildApp, loadConfig } from "@maple/app-api/testkit";
import { renderNotification } from "@maple/app-worker/testkit";
import { actOnIncident, alertDuty, dispatchOnce, inSystemTx, listIncidents, openException, recordIncident, sendDutyAlert, type AdminActor, type AdminDeps, type Duty, type NotifyDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { harness, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let h: Harness;
let mail: MemoryNotifier;
let duty: Duty = { emails: ["night@duty.test"], phones: ["+14165550123"] };
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  mail = new MemoryNotifier();
});
afterAll(async () => { await db.dispose(); });

const drain = async () => {
  const notify = { pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.deps.piiKey, tokenPepper: h.deps.tokenPepper, sender: mail, webOrigin: "https://www.maple.test", render: renderNotification } as NotifyDeps;
  await dispatchOnce({ pool: h.sys.pool, now: h.clock.now(), logger: memoryLogger(), handlers: { "duty.alert": (row) => sendDutyAlert(notify, duty, row) } });
};
const problem = (severity: "P0" | "P1" | "P2", key: string) => inSystemTx(h.sys.pool, (tx) =>
  openException(tx, { orderId: null, storeId: seedIds.bobaLab, type: "PAYMENT_UNKNOWN", severity, slaMinutes: 15, details: { key }, now: h.clock.now() }));
const hear = async () => { const from = mail.sent.length; await alertDuty({ ...h.sys, env: "ci" }); await drain(); return mail.sent.slice(from); };

describe("the person on duty", () => {
  it("hears of a P1 once by email and text, again when it is late and nobody took it, and never of a P2", async () => {
    await problem("P2", "quiet");
    expect(await hear()).toEqual([]);
    await problem("P1", "loud");
    const first = await hear();
    expect(first.map((m) => [m.channel, m.to]).sort()).toEqual([["EMAIL", "night@duty.test"], ["SMS", "+14165550123"]]);
    expect(first[0]?.body).toContain("P1 PAYMENT_UNKNOWN, Boba Lab King St");
    expect(await hear()).toEqual([]);
    h.clock.advance(16 * 60_000);
    expect((await hear()).map((m) => m.channel).sort()).toEqual(["EMAIL", "SMS"]);
    expect(await hear()).toEqual([]);
  });

  it("a dispute's day to answer is longer than a day away, and being late with it is still told; test orders only where all are", async () => {
    const before = h.clock.now().toISOString();
    await inSystemTx(h.sys.pool, (tx) => openException(tx, { orderId: null, storeId: seedIds.bobaLab, type: "DISPUTE_OPENED", severity: "P1", slaMinutes: 24 * 60, details: { key: "slow" }, now: h.clock.now() }));
    expect(await hear()).toHaveLength(2);
    h.clock.advance(24 * 3_600_000 + 60_000);
    expect((await hear()).filter((m) => m.body.includes("DISPUTE_OPENED"))).toHaveLength(2);
    const order = (await db.owner.query("SELECT id FROM orders WHERE NOT livemode LIMIT 1")).rows[0]?.id as string | undefined;
    if (order) {
      await inSystemTx(h.sys.pool, (tx) => openException(tx, { orderId: order, storeId: seedIds.bobaLab, type: "CAPTURE_FAILED", severity: "P0", slaMinutes: 15, details: {}, now: h.clock.now() }));
      expect((await alertDuty({ ...h.sys, env: "production" })).changed).toBe(0);
    }
    h.clock.set(before);
  });

  it("nobody is told again about a problem somebody has taken", async () => {
    await problem("P0", "taken");
    expect(await hear()).toHaveLength(2);
    await db.owner.query("UPDATE order_exceptions SET status = 'IN_PROGRESS', version = version + 1 WHERE details->>'key' = 'taken'");
    h.clock.advance(20 * 60_000);
    expect(await hear()).toEqual([]);
  });

  it("without addresses the ADMINs get the email; steps that gave up are told once an hour", async () => {
    duty = { emails: [], phones: [] };
    await db.owner.query("INSERT INTO outbox (topic, aggregate_id, effect_key, payload, status, available_at) VALUES ('notify.send', $1, 'gone', '{}', 'DEAD', $2)", [seedIds.bobaLab, h.clock.now()]);
    const told = await hear();
    expect(told.map((m) => m.to)).toEqual(["admin@test.maple"]);
    expect(told[0]?.body).toContain("1 background steps gave up");
    expect(told[0]?.body).toContain("notify.send");
    expect(await hear()).toEqual([]);
    expect(JSON.stringify((await db.owner.query("SELECT * FROM notifications WHERE recipient_kind = 'DUTY'")).rows)).not.toMatch(/@|4165550123/);
  });
});

describe("GET /healthz/worker", () => {
  const ask = async () => (await buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true,
    workerSeenAt: async () => (await h.deps.pool.query<{ at: Date | null }>("SELECT worker_seen_at() AS at")).rows[0]?.at ?? null }).request("/healthz/worker")).status;
  const sample = (ago: string) => db.owner.query(`INSERT INTO service_health (instance_id, sampled_at, service, version, started_at, interval_s, cpu_pct, load_1m, cores, rss_bytes, heap_used_bytes, heap_limit_bytes,
    machine_total_bytes, machine_free_bytes, loop_p99_ms, requests, errors, slow) VALUES (gen_random_uuid(), now() - $1::interval, 'worker', 'abc1234', now() - interval '1 day', 60, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0)`, [ago]);
  it("says no until the worker reported, and again when it went quiet", async () => {
    expect(await ask()).toBe(503);
    await sample("10 minutes");
    expect(await ask()).toBe(503);
    await sample("30 seconds");
    expect(await ask()).toBe(200);
  });
});

describe("the register of privacy incidents", () => {
  const as = (role: AdminActor["role"], fresh = true): AdminActor => ({ userId: "00000000-0000-7000-8000-000000000005", role, requestId: "req_test", ip: "127.0.0.1", recentAuthAt: fresh ? h.clock.now() : new Date(0) });
  const deps = (): AdminDeps => ({ ...h.sys, requireMfa: true, env: "ci" }) as never;
  const REASON = "Decided with counsel on the phone";
  const body = () => ({ detected_at: h.clock.now().toISOString(), severity: "SEV1" as const, personal_info_involved: true, affected_count: 40, description: "A list of orders was sent to the wrong restaurant." });

  it("is for ADMINs with a fresh code, and refuses the future", async () => {
    await expect(listIncidents(deps(), as("OPS"))).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(recordIncident(deps(), as("ADMIN", false), body())).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    await expect(recordIncident(deps(), as("ADMIN"), { ...body(), detected_at: new Date(h.clock.now().getTime() + 60_000).toISOString() })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("can't be closed while the law still asks something; every step is on the audit log; it is kept 24 months", async () => {
    const i = (await recordIncident(deps(), as("ADMIN"), body())).incidents[0];
    if (!i) throw new Error("not recorded");
    expect(i).toMatchObject({ harm: null, closed_at: null });
    expect(i.keep_until.slice(0, 10)).toBe("2029-01-15");
    const act = (action: "harm_yes" | "regulator_told" | "people_told" | "close") => actOnIncident(deps(), as("ADMIN"), i.id, { action, reason: REASON });
    const refused = (reason: string) => expect(act("close")).rejects.toMatchObject({ details: { reason } });
    await refused("HARM");
    await act("harm_yes");
    await refused("REGULATOR");
    await act("regulator_told");
    await refused("PEOPLE");
    await act("people_told");
    expect((await act("close")).incidents[0]?.closed_at).toBeTruthy();
    await refused("CLOSED");
    const log = (await db.owner.query("SELECT action FROM audit_log WHERE target_id = $1 ORDER BY id", [i.id])).rows.map((r) => r.action);
    expect(log).toEqual(["incident.record", "incident.harm_yes", "incident.regulator_told", "incident.people_told", "incident.close"]);
  });
});
