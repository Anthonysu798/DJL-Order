// specs/00 §5 step 4 against real Postgres + RLS (role app_rw).
import { asActor, createTestDb, type TestDb } from "./fixtures/testDb.ts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { claimIdempotencyKey, completeIdempotencyKey, releaseIdempotencyKey, withIdempotency, type IdempotencyRequest } from "../src/idempotency/index.ts";

let db: TestDb;
beforeAll(async () => { db = await createTestDb(); });
afterAll(async () => { await db.dispose(); });

const NOW = new Date("2026-12-21T18:00:00Z");
const ctx = (actorKey: string) => ({ kind: "guest" as const, actorKey });
const req = (over: Partial<IdempotencyRequest> = {}): IdempotencyRequest => ({
  actorKey: "guest:a", operation: "create_cart", key: "key-0001", request: { store: "str_1", qty: 2 }, ttlMs: 60_000, now: NOW, ...over,
});

describe("withIdempotency", () => {
  it("runs once, then replays the stored response for the same key and same request (any key order)", async () => {
    await asActor(db, ctx("guest:a"), async (tx) => {
      let runs = 0;
      const first = await withIdempotency(tx, req(), async () => ({ status: 201, body: { cart: "crt_1", n: ++runs } }));
      const again = await withIdempotency(tx, req({ request: { qty: 2, store: "str_1" } }), async () => ({ status: 201, body: { cart: "crt_2", n: ++runs } }));
      expect(first).toEqual({ status: 201, body: { cart: "crt_1", n: 1 }, replayed: false });
      expect(again).toEqual({ status: 201, body: { cart: "crt_1", n: 1 }, replayed: true });
      expect(runs).toBe(1);
    });
  });

  it("same key with a different request is IDEMPOTENCY_CONFLICT", async () => {
    await asActor(db, ctx("guest:a"), async (tx) => {
      await withIdempotency(tx, req(), async () => ({ status: 201, body: {} }));
      await expect(withIdempotency(tx, req({ request: { store: "str_1", qty: 3 } }), async () => ({ status: 201, body: {} })))
        .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    });
  });

  it("an expired key is reused for a new request", async () => {
    await asActor(db, ctx("guest:a"), async (tx) => {
      await withIdempotency(tx, req({ ttlMs: 1_000 }), async () => ({ status: 201, body: { v: 1 } }));
      const later = new Date(NOW.getTime() + 5_000);
      const r = await withIdempotency(tx, req({ now: later, request: { other: true } }), async () => ({ status: 200, body: { v: 2 } }));
      expect(r).toEqual({ status: 200, body: { v: 2 }, replayed: false });
    });
  });

  it("keys are per actor: another actor's key never replays and is invisible (RLS)", async () => {
    await asActor(db, ctx("guest:a"), async (tx) => {
      await withIdempotency(tx, req(), async () => ({ status: 201, body: { owner: "a" } }));
      await tx.query("SELECT set_config('app.actor_key', 'guest:b', true)");
      const b = await withIdempotency(tx, req({ actorKey: "guest:b" }), async () => ({ status: 201, body: { owner: "b" } }));
      expect(b.body).toEqual({ owner: "b" });
      const visible = await tx.query("SELECT actor_key FROM idempotency_keys");
      expect(visible.rows).toEqual([{ actor_key: "guest:b" }]);
    });
  });

  it("an actor cannot write a key row for someone else", async () => {
    await asActor(db, ctx("guest:a"), async (tx) => {
      await expect(withIdempotency(tx, req({ actorKey: "guest:z" }), async () => ({ status: 201, body: {} }))).rejects.toThrow(/row-level security/);
    });
  });

  it("rejects malformed keys", async () => {
    await asActor(db, ctx("guest:a"), async (tx) => {
      await expect(withIdempotency(tx, req({ key: "short" }), async () => ({ status: 201, body: {} }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
      await expect(withIdempotency(tx, req({ key: "bad key with spaces" }), async () => ({ status: 201, body: {} }))).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    });
  });
});

// The staff console's writes (admin/writeOnce.ts): the key is taken and committed, the work runs in its own
// transactions, and afterwards the answer is stored or the key is given back.
describe("claim, complete and release as separate steps", () => {
  const at = (ms: number) => new Date(NOW.getTime() + ms);

  it("a claim stands for its hold: the same request meanwhile is 'in progress', other words conflict, and afterwards the key is free", async () => {
    await asActor(db, ctx("guest:a"), async (tx) => {
      const r = req({ key: "steps-0001", ttlMs: 3_600_000 });
      expect(await claimIdempotencyKey(tx, r, 120_000)).toBeNull();
      await expect(claimIdempotencyKey(tx, { ...r, now: at(60_000) }, 120_000)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", message: expect.stringContaining("still in progress") });
      await expect(claimIdempotencyKey(tx, { ...r, now: at(60_000), request: { other: true } }, 120_000)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", message: expect.stringContaining("different request") });
      expect(await claimIdempotencyKey(tx, { ...r, now: at(120_000), request: { other: true } }, 120_000)).toBeNull(); // the first one died without an answer
    });
  });

  it("a claim that lapsed and was taken by other words is not answered by the first request", async () => {
    await asActor(db, ctx("guest:a"), async (tx) => {
      const first = req({ key: "steps-0004" });
      const second = { ...first, now: at(120_000), request: { other: true } };
      await claimIdempotencyKey(tx, first, 120_000);
      await claimIdempotencyKey(tx, second, 120_000);
      await completeIdempotencyKey(tx, first, { status: 200, body: { late: true } });
      await expect(claimIdempotencyKey(tx, second, 120_000)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", details: { reason: "IN_PROGRESS" } });
    });
  });

  it("a stored answer is replayed for the whole TTL, counted from the request, and a release does not take it away", async () => {
    await asActor(db, ctx("guest:a"), async (tx) => {
      const r = req({ key: "steps-0002", ttlMs: 3_600_000 });
      await claimIdempotencyKey(tx, r, 120_000);
      await completeIdempotencyKey(tx, r, { status: 200, body: { staff: 3 } });
      await releaseIdempotencyKey(tx, r);
      expect(await claimIdempotencyKey(tx, { ...r, now: at(3_599_000) }, 120_000)).toEqual({ status: 200, body: { staff: 3 } });
      expect(await claimIdempotencyKey(tx, { ...r, now: at(3_600_000) }, 120_000)).toBeNull();
    });
  });

  it("a released claim leaves no row, so the same key may carry the same or other words; another request's claim is not released", async () => {
    await asActor(db, ctx("guest:a"), async (tx) => {
      const r = req({ key: "steps-0003" });
      await claimIdempotencyKey(tx, r, 120_000);
      await releaseIdempotencyKey(tx, { ...r, request: { other: true } }); // not this request's claim: stays
      expect((await tx.query("SELECT status FROM idempotency_keys WHERE key = 'steps-0003'")).rows).toEqual([{ status: "IN_PROGRESS" }]);
      await releaseIdempotencyKey(tx, r);
      expect((await tx.query("SELECT 1 FROM idempotency_keys WHERE key = 'steps-0003'")).rowCount).toBe(0);
      expect(await claimIdempotencyKey(tx, { ...r, request: { other: true } }, 120_000)).toBeNull();
    });
  });
});
