// specs/00 §5 step 4 against real Postgres + RLS (role app_rw).
import { asActor, createTestDb, type TestDb } from "./fixtures/testDb.ts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withIdempotency, type IdempotencyRequest } from "../src/idempotency/index.ts";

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
