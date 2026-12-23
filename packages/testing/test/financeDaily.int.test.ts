// finance.daily (04 §11): fees at the provider vs our payments, queued in reconciliation_items, idempotent per day.
import { acceptOrder, reconcileFeesForDay, type MerchantActor } from "@maple/core";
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

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
});
afterAll(async () => { await db.dispose(); });

describe("finance.daily", () => {
  it("is clean after a capture, reports a fee mismatch once, and re-runs add nothing", async () => {
    const c = await guestReadyToPay(h, 901);
    await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
    const o = await orderFor(db.owner, c.checkoutId);
    if (!o) throw new Error("no order");
    const v = (await db.owner.query("SELECT version FROM orders WHERE id = $1", [o.id])).rows[0].version as number;
    await acceptOrder({ pool: h.deps.pool, clock: h.clock }, staff, { orderId: o.id, expectedVersion: v, prepMinutes: 10 });
    await drain(h);
    expect((await reconcileFeesForDay(h.sys, h.clock.now())).changed).toBe(0);

    // The fee is immutable (01 §3.2 trigger); simulate a drifted row by bypassing triggers for this one statement.
    await db.owner.query("BEGIN");
    await db.owner.query("SET LOCAL session_replication_role = replica");
    await db.owner.query("UPDATE payments SET application_fee_cents = application_fee_cents + 1 WHERE order_id = $1", [o.id]);
    await db.owner.query("COMMIT");
    expect((await reconcileFeesForDay(h.sys, h.clock.now())).changed).toBe(1);
    expect((await reconcileFeesForDay(h.sys, h.clock.now())).changed).toBe(0);
    const items = await db.owner.query("SELECT kind, order_id, expected_cents, actual_cents, status FROM reconciliation_items");
    expect(items.rows).toHaveLength(1);
    expect(items.rows[0]).toMatchObject({ kind: "APP_FEE_MISMATCH", order_id: o.id, status: "OPEN" });
    expect(Number(items.rows[0].expected_cents) - Number(items.rows[0].actual_cents)).toBe(1);
  });
});
