// Transactional outbox: enqueue in the write transaction (app_rw), dispatch after commit (app_system). A topic anybody may
// queue: money and tickets need an order the caller reaches (0068, rtDatabaseLogin.int.test.ts).
import { memoryLogger } from "@maple/observability";
import { asActor, createTestDb, type TestDb } from "./fixtures/testDb.ts";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { triesFor } from "../src/outbox/onceOnly.ts";
import { backoffMs, dispatchOnce, enqueueEffect, sweepOutbox, type Outcome, type OutboxRow } from "../src/outbox/index.ts";

let db: TestDb;
let system: Pool;
beforeAll(async () => { db = await createTestDb(); system = db.poolAs("app_system"); });
afterAll(async () => { await db.dispose(); });
beforeEach(async () => { await db.owner.query("TRUNCATE outbox"); });

const T0 = new Date("2026-12-21T18:00:00Z");
const AGG = "01890000-0000-7000-8000-000000000001";
const at = (ms: number) => new Date(T0.getTime() + ms);

const EVENT = { provider: "stripe", event_id: "evt_1", event_type: "x", account: null, object_id: null } as const;
const NOTICE = { topic: "webhook.process", payload: EVENT } as const;
async function enqueueCommitted(effectKey: string, topic: "webhook.process" | "webhook.conflict_check" = "webhook.process"): Promise<boolean> {
  await db.owner.query("BEGIN");
  await db.owner.query("SET LOCAL ROLE app_rw");
  const queued = await enqueueEffect(db.owner, { ...(topic === "webhook.process" ? NOTICE : { topic, payload: { ...EVENT, type: "x", livemode: false } }), aggregateId: AGG, effectKey, availableAt: T0 });
  await db.owner.query("COMMIT");
  return queued;
}

const statusOf = async (key: string) => (await db.owner.query("SELECT status, attempts, last_error, available_at FROM outbox WHERE effect_key = $1", [key])).rows[0];
const run = (handler: (r: OutboxRow) => Promise<Outcome>, now = T0, extra = {}) =>
  dispatchOnce({ pool: system, now, logger: memoryLogger(), handlers: { "webhook.process": handler }, ...extra });

describe("outbox", () => {
  it("duplicate enqueue with the same effect key is a no-op (EC-081 style replay)", async () => {
    expect(await enqueueCommitted("capture:ord_1")).toBe(true);
    expect(await enqueueCommitted("capture:ord_1")).toBe(false);
    expect((await db.owner.query("SELECT count(*)::int AS n FROM outbox")).rows[0].n).toBe(1);
  });

  it("app_rw can insert but cannot read or change the outbox", async () => {
    await enqueueCommitted("capture:ord_1");
    await asActor(db, null, async (tx) => {
      expect((await tx.query("SELECT * FROM outbox")).rows).toEqual([]);
    });
    await asActor(db, null, async (tx) => {
      await expect(tx.query("UPDATE outbox SET status = 'DONE'")).rejects.toThrow(/permission denied/);
    });
  });

  it("an enqueue in a rolled-back transaction never dispatches", async () => {
    await asActor(db, null, async (tx) => {
      await enqueueEffect(tx, { ...NOTICE, aggregateId: AGG, effectKey: "capture:rolled", availableAt: T0 });
    });
    expect((await run(async () => ({ kind: "DONE" }))).claimed).toBe(0);
  });

  it("DONE settles; the handler sees the effect key to send as the provider idempotency key", async () => {
    await enqueueCommitted("capture:ord_1");
    const seen: string[] = [];
    const report = await run(async (r) => { seen.push(r.effectKey); return { kind: "DONE" }; });
    expect(report).toMatchObject({ claimed: 1, done: 1 });
    expect(seen).toEqual(["capture:ord_1"]);
    expect(await statusOf("capture:ord_1")).toMatchObject({ status: "DONE", attempts: 1, last_error: null });
  });

  it("RETRY backs off and comes back; after max attempts it is DEAD", async () => {
    await enqueueCommitted("capture:ord_1");
    await run(async () => ({ kind: "RETRY", error: "429" }));
    const s1 = await statusOf("capture:ord_1");
    expect(s1).toMatchObject({ status: "PENDING", attempts: 1 });
    expect(new Date(s1.available_at).getTime()).toBe(T0.getTime() + backoffMs(1));
    expect((await run(async () => ({ kind: "DONE" }), T0)).claimed).toBe(0); // not before the backoff
    await run(async () => ({ kind: "RETRY", error: "429" }), at(backoffMs(1)), { maxAttempts: 2 });
    expect(await statusOf("capture:ord_1")).toMatchObject({ status: "DEAD", attempts: 2 });
  });

  /** A money effect, written as the owner: app_rw would need an order for it (0068). */
  const enqueueMoney = (key: string) => db.owner.query("INSERT INTO outbox (topic, aggregate_id, effect_key, payload, available_at) VALUES ('payment.capture', $1, $2, '{}', $3)", [AGG, key, T0]);
  const runMoney = (handler: (r: OutboxRow) => Promise<Outcome>, now = T0) => dispatchOnce({ pool: system, now, logger: memoryLogger(), handlers: { "payment.capture": handler } });
  const crash = (key: string) => system.query("UPDATE outbox SET status = 'IN_FLIGHT', attempts = 1, available_at = $1 WHERE effect_key = $2", [at(-1), key]);

  it("EC-222: for money, a throwing handler and an expired lease both become UNKNOWN — never re-sent blind", async () => {
    await enqueueMoney("capture:throw");
    expect((await runMoney(async () => { throw new Error("socket hang up"); })).unknown).toBe(1);
    expect(await statusOf("capture:throw")).toMatchObject({ status: "UNKNOWN" });
    await enqueueMoney("capture:crash");
    await crash("capture:crash");
    let called = 0;
    expect((await runMoney(async () => { called++; return { kind: "DONE" }; })).expiredLeases).toBe(1);
    expect(called).toBe(0);
    expect(await statusOf("capture:crash")).toMatchObject({ status: "UNKNOWN" });
  });

  it("everything else runs again after a crash or an error: a timer or a message must not be lost", async () => {
    await enqueueCommitted("timer:throw");
    expect((await run(async () => { throw new Error("connection reset"); })).retried).toBe(1);
    expect(await statusOf("timer:throw")).toMatchObject({ status: "PENDING", attempts: 1 });
    await enqueueCommitted("timer:crash");
    await crash("timer:crash");
    const seen: string[] = [];
    await run(async (r) => { seen.push(r.effectKey); return { kind: "DONE" }; });
    expect(seen).toContain("timer:crash");
    expect(await statusOf("timer:crash")).toMatchObject({ status: "DONE" });
  });

  it("a step that takes its worker down every time ends too", async () => {
    await enqueueCommitted("timer:poison");
    await crash("timer:poison");
    await db.owner.query("UPDATE outbox SET attempts = 14 WHERE effect_key = 'timer:poison'");
    const seen: string[] = [];
    await run(async (r) => { seen.push(r.effectKey); return { kind: "DONE" }; });
    expect(seen).not.toContain("timer:poison");
    expect(await statusOf("timer:poison")).toMatchObject({ status: "DEAD" });
  });

  it("a second worker leaves rows alone that wait behind a slow call, and a late answer still counts", async () => {
    await enqueueMoney("capture:slow");
    await enqueueMoney("capture:waiting");
    let time = T0;
    const seen: string[] = [];
    await dispatchOnce({ pool: system, now: T0, clock: () => time, logger: memoryLogger(), handlers: { "payment.capture": async (r) => {
      seen.push(r.effectKey);
      if (r.effectKey === "capture:slow") {
        time = at(90_000); // longer than its lease; meanwhile the other worker looks around
        expect((await runMoney(async () => ({ kind: "DONE" }), at(-1))).claimed).toBe(0);
        await dispatchOnce({ pool: system, now: at(61_000), logger: memoryLogger(), handlers: {}, batchSize: 0 });
        expect(await statusOf("capture:slow")).toMatchObject({ status: "UNKNOWN" });
        expect(await statusOf("capture:waiting")).toMatchObject({ status: "PENDING" });
      }
      return { kind: "DONE" };
    } } });
    expect(seen).toEqual(["capture:slow", "capture:waiting"]);
    expect(await statusOf("capture:slow")).toMatchObject({ status: "DONE", last_error: null });
  });

  it("waits out an outage of an hour, but gives up on tickets and couriers after two minutes", () => {
    const reach = (tries: number) => Array.from({ length: tries - 1 }, (_, i) => backoffMs(i + 1)).reduce((a, b) => a + b, 0);
    expect(reach(triesFor("notify.send"))).toBeGreaterThan(3_600_000 * 0.9);
    expect(reach(triesFor("pos.submit"))).toBeLessThan(150_000);
  });

  it("the sweep forgets messages and events half a year old, never money", async () => {
    const old = new Date(T0.getTime() - 200 * 86_400_000);
    await enqueueCommitted("old:event");
    await enqueueCommitted("new:event");
    await enqueueMoney("old:capture");
    await db.owner.query("UPDATE outbox SET status = 'DONE', created_at = CASE WHEN effect_key LIKE 'old:%' THEN $1::timestamptz ELSE $2 END", [old, T0]);
    const hook = (provider: string, id: string, done: Date | null) => db.owner.query("INSERT INTO inbound_webhooks (provider, provider_event_id, received_at, signature_valid, payload_sha256, payload, processed_at) VALUES ($1, $2, $3, true, '\\x00', '{}', $4)", [provider, id, old, done]);
    await hook("stripe", "evt_old", old); await hook("stripe", "evt_waiting", null); await hook("deliverect", "menu_old", old);
    expect(await sweepOutbox({ pool: system, clock: { now: () => T0 } })).toBe(2);
    expect((await db.owner.query("SELECT effect_key FROM outbox ORDER BY 1")).rows.map((r) => r.effect_key)).toEqual(["new:event", "old:capture"]);
    expect((await db.owner.query("SELECT provider_event_id AS id FROM inbound_webhooks ORDER BY 1")).rows.map((r) => r.id)).toEqual(["evt_waiting", "menu_old"]);
  });

  it("two dispatchers never claim the same row (SKIP LOCKED)", async () => {
    for (let i = 0; i < 10; i++) await enqueueCommitted(`capture:ord_${i}`);
    const seen: string[] = [];
    const handler = async (r: OutboxRow): Promise<Outcome> => { seen.push(r.effectKey); return { kind: "DONE" }; };
    await Promise.all([run(handler, T0, { batchSize: 6 }), run(handler, T0, { batchSize: 6 })]);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBe(10);
  });

  it("a topic without a handler goes DEAD instead of looping", async () => {
    await enqueueCommitted("notify:1", "webhook.conflict_check");
    expect((await run(async () => ({ kind: "DONE" }))).dead).toBe(1);
  });
});
