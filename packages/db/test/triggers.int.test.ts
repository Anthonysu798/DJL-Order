// specs/01 §3.2 triggers and §5 invariants 1, 4, 6. Run as the owner role: these guards hold for every role.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./fixtures/testDb.ts";
import { tenantIds } from "./fixtures/tenantFixture.ts";

const A = tenantIds("a");
let db: TestDb;
beforeAll(async () => { db = await createTestDb({ fixtures: true }); });
afterAll(async () => { await db.dispose(); });

async function inTx(fn: () => Promise<void>): Promise<void> {
  await db.owner.query("BEGIN");
  try { await fn(); } finally { await db.owner.query("ROLLBACK"); }
}
const fails = (sql: string, params: unknown[], pattern: RegExp) =>
  inTx(async () => { await expect(db.owner.query(sql, params)).rejects.toThrow(pattern); });

describe("append-only tables", () => {
  it.each([
    ["quotes", "UPDATE quotes SET tip_cents = 0 WHERE id = $1", [A.quote]],
    ["quotes", "DELETE FROM quotes WHERE id = $1", [A.quote]],
    ["order_items", "UPDATE order_items SET quantity = 2 WHERE order_id = $1", [A.order]],
    ["order_events", "DELETE FROM order_events WHERE order_id = $1", [A.order]],
    ["consent_records", "UPDATE consent_records SET granted = true WHERE user_id = $1", [A.customer]],
  ])("%s rejects %s", (_t, sql, params) => fails(sql, params, /append-only/));

  it("TRUNCATE is blocked too", () => fails("TRUNCATE order_events CASCADE", [], /append-only/));
  it("payments and refunds are never deleted", () => fails("DELETE FROM refunds WHERE order_id = $1", [A.order], /not allowed/));
});

describe("payments column guard", () => {
  it("allows status, captured amount and payment method with a version bump", () =>
    inTx(async () => {
      const res = await db.owner.query(
        `UPDATE payments SET status = 'CAPTURED', amount_captured_cents = amount_authorized_cents,
           payment_method_last4 = '4242', version = version + 1 WHERE id = $1`, [A.payment]);
      expect(res.rowCount).toBe(1);
    }));

  it.each([
    ["amount_authorized_cents", "amount_authorized_cents = 1"],
    ["application_fee_cents", "application_fee_cents = 0"],
    ["stripe_account_id", "stripe_account_id = 'acct_evil'"],
    ["order_id", "order_id = order_id, livemode = NOT livemode"],
  ])("rejects a change to %s", (_c, set) =>
    fails(`UPDATE payments SET ${set}, version = version + 1 WHERE id = $1`, [A.payment], /cannot be changed/));
});

describe("optimistic locking (version = OLD.version + 1)", () => {
  it("rejects an update that does not bump version", () =>
    fails("UPDATE orders SET tip_cents = 0 WHERE id = $1", [A.order], /version must be/));
  it("rejects a version jump", () =>
    fails("UPDATE checkouts SET status = 'EXPIRED', version = version + 2 WHERE id = $1", [A.checkout], /version must be/));
  it("accepts version + 1", () =>
    inTx(async () => {
      const res = await db.owner.query("UPDATE merchants SET status = 'ACTIVE', version = version + 1 WHERE id = $1", [A.merchant]);
      expect(res.rowCount).toBe(1);
    }));
});

describe("invariants (specs/01 §5)", () => {
  it("1: one cart has at most one order", () =>
    fails(`INSERT INTO orders (id, short_code, store_id, merchant_id, user_id, checkout_id, quote_id, cart_id, channel, fulfillment_type,
        subtotal_cents, service_fee_cents, delivery_fee_cents, tax_cents, tip_cents, discount_cents, total_cents, accept_deadline_at, customer_name_for_pickup)
      SELECT gen_random_uuid(), 'ZZZZZZ', store_id, merchant_id, user_id, gen_random_uuid(), gen_random_uuid(), cart_id, channel, fulfillment_type,
        subtotal_cents, service_fee_cents, delivery_fee_cents, tax_cents, tip_cents, discount_cents, total_cents, accept_deadline_at, customer_name_for_pickup
      FROM orders WHERE id = $1`, [A.order], /orders_cart_id_key|violates/));

  it("4: refunded ≤ captured ≤ authorized", async () => {
    await fails("UPDATE payments SET amount_captured_cents = amount_authorized_cents + 1, version = version + 1 WHERE id = $1",
      [A.payment], /check constraint/);
    await fails("UPDATE payments SET amount_refunded_cents = 1, version = version + 1 WHERE id = $1", [A.payment], /check constraint/);
  });

  it("6: at most one active delivery per order", () =>
    fails("INSERT INTO deliveries (id, order_id, attempt, provider, status) VALUES (gen_random_uuid(), $1, 2, 'MOCK', 'ASSIGNED')",
      [A.order], /deliveries_one_active/));
});
