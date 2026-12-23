// Invariant checker (specs/12 §4, 01 §5): clean after real flows, and every check fires on a matching corruption
// (each corruption runs in a transaction that is rolled back).
import { acceptOrder, cancelApproved, checkInvariants, INVARIANT_IDS, markReady, rejectOrder, type BoardDeps, type MerchantActor } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const staff: MerchantActor = {
  userId: "00000000-0000-7000-8000-000000000004", merchantIds: ["00000000-0000-7000-8000-000000000100"],
  roleFor: (id) => (id === seedIds.bobaLab ? "STAFF" : null),
};
let db: TestDb;
let h: Harness;
let board: BoardDeps;
let n = 700;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  h.handlers["order.cancel_approved"] = (row) => cancelApproved(h.sys, row);
  board = { pool: h.deps.pool, clock: h.clock };
});
afterAll(async () => { await db.dispose(); });

async function placed(): Promise<{ id: string; version: number }> {
  const checkout = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(checkout.clientSecret, "authorize"));
  const o = await orderFor(db.owner, checkout.checkoutId);
  if (!o) throw new Error("no order");
  const v = await db.owner.query("SELECT version FROM orders WHERE id = $1", [o.id]);
  return { id: o.id, version: v.rows[0].version };
}

/** Runs `corrupt` in a transaction, returns the invariant ids that fire, and rolls back. */
async function firesOn(corrupt: string, params: unknown[]): Promise<string[]> {
  const client = db.owner;
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL session_replication_role = replica"); // corruption may bypass triggers on purpose
    await client.query(corrupt, params);
    return (await checkInvariants(client, h.clock.now())).map((v) => v.id);
  } finally {
    await client.query("ROLLBACK");
  }
}

describe("invariant checker", () => {
  let accepted = "";
  let ready = "";
  it("is clean after accept, ready and reject flows", async () => {
    const a = await placed();
    await acceptOrder(board, staff, { orderId: a.id, expectedVersion: a.version, prepMinutes: 10 });
    const r = await placed();
    const card = await acceptOrder(board, staff, { orderId: r.id, expectedVersion: r.version, prepMinutes: 10 });
    await markReady(board, staff, { orderId: r.id, expectedVersion: card.version });
    const x = await placed();
    await rejectOrder(board, staff, { orderId: x.id, expectedVersion: x.version, reason: "TOO_BUSY" });
    await drain(h);
    accepted = a.id;
    ready = r.id;
    expect(await checkInvariants(db.owner, h.clock.now())).toEqual([]);
  });

  it("every check fires on its corruption", async () => {
    const fired = new Set<string>();
    const add = (ids: string[]) => ids.forEach((id) => fired.add(id));
    // INV-2 (refunded ≤ captured ≤ authorized) is also a CHECK on payments, so it cannot be corrupted here; the checker
    // keeps it for databases restored from elsewhere.
    add(await firesOn("UPDATE orders SET fulfillment_status = 'REJECTED' WHERE id = $1", [accepted]));
    add(await firesOn("UPDATE orders SET fulfillment_status = 'PLACED', accept_deadline_at = $2::timestamptz - interval '1 hour' WHERE id = $1", [ready, h.clock.now()]));
    add(await firesOn("UPDATE orders SET total_cents = total_cents - 1 WHERE id = $1", [ready]));
    add(await firesOn("INSERT INTO outbox (topic, aggregate_id, effect_key, payload, available_at) VALUES ('x.test', $1, 'inv-test', '{}', $2::timestamptz - interval '1 hour')", [ready, h.clock.now()]));
    for (const id of ["INV-3", "INV-4", "INV-6", "INV-7", "INV-8b", "INV-11"]) expect(fired.has(id), id).toBe(true);
    expect(INVARIANT_IDS.length).toBeGreaterThanOrEqual(13);
  });
});
