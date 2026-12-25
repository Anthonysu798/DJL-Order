// Transactional outbox: enqueue in the write transaction (app_rw), dispatch after commit (app_system). A topic anybody may
// queue: money and tickets need an order the caller reaches (0068, rtDatabaseLogin.int.test.ts).
import { memoryLogger } from "@maple/observability";
import { asActor, createTestDb, type TestDb } from "./fixtures/testDb.ts";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { backoffMs, dispatchOnce, enqueueEffect, type Outcome, type OutboxRow } from "../src/outbox/index.ts";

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

  it("EC-222: a throwing handler and an expired lease both become UNKNOWN — never re-sent blind", async () => {
    await enqueueCommitted("capture:throw");
    const r1 = await run(async () => { throw new Error("socket hang up"); });
    expect(r1.unknown).toBe(1);
    expect(await statusOf("capture:throw")).toMatchObject({ status: "UNKNOWN" });

    await enqueueCommitted("capture:crash");
    await system.query("UPDATE outbox SET status = 'IN_FLIGHT', available_at = $1 WHERE effect_key = 'capture:crash'", [at(-1)]);
    let called = 0;
    const r2 = await run(async () => { called++; return { kind: "DONE" }; });
    expect(r2.expiredLeases).toBe(1);
    expect(called).toBe(0);
    expect(await statusOf("capture:crash")).toMatchObject({ status: "UNKNOWN" });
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
