// RT-032 (specs/14 §4), second line of defence: the same attacks as rtRoleStepUp.int.test.ts, written straight to the
// database as role app_rw with the row-level-security context a STAFF member's (or a customer's) request runs under.
// This is what one injected statement, or one use case that forgets `requireRole`, could do. Every title states the SAFE
// behaviour (the database says no, or no row matches): a test that fails here is a finding, not a broken test.
// Every write runs inside `asActor`, which always rolls back, so no attack is kept.
import { randomBytes, randomUUID } from "node:crypto";
import { merchantDbContext } from "@maple/core";
import type { DbActorContext } from "@maple/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asActor } from "../src/db/testDb.ts";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, guestReadyToPay, harness, orderFor } from "./paymentsFlow.fixture.ts";
import { A, B, PEOPLE, actorOf, seededTwoStores } from "./rtTwoStores.fixture.ts";

const ALICE = "00000000-0000-7000-8000-000000000001"; // a customer of the seed, member of no restaurant
/** insufficient_privilege: grants, row-level security, guard triggers. A row that breaks some value check first was never judged. */
const SAYS_NO = new Set(["42501"]);

let db: TestDb;
let staffCtx: DbActorContext;
let sessionHash = "";

beforeAll(async () => {
  db = await createTestDb();
  await seededTwoStores(db);
  staffCtx = merchantDbContext(await actorOf(db, PEOPLE.staff.id));
  // Alice signed in an hour ago, as a customer. Only the hash of her cookie is kept, as in production.
  const hash = randomBytes(32);
  sessionHash = hash.toString("hex");
  await db.owner.query(
    `INSERT INTO web_sessions (id, token_hash, user_id, kind, recent_auth_at, last_seen_at, expires_at)
     VALUES ($1, $2, $3, 'CUSTOMER', now() - interval '1 hour', now(), now() + interval '1 day')`, [randomUUID(), hash, ALICE]);
}, 180_000);
afterAll(async () => { await db.dispose(); });

/** "refused", or what the write did. Only the database saying no counts; any other error is a mistake in this test. */
async function write(ctx: DbActorContext, sql: string, args: readonly unknown[]): Promise<string> {
  return asActor(db, ctx, async (c) => {
    try {
      const r = await c.query<Record<string, unknown>>(sql, [...args]);
      return r.rowCount ? `wrote ${r.rowCount} row(s): ${JSON.stringify(r.rows[0] ?? {})}` : "refused";
    } catch (error) {
      if (SAYS_NO.has((error as { code?: string }).code ?? "")) return "refused";
      throw error;
    }
  });
}
const one = async (sql: string, args: readonly unknown[]) => (await db.owner.query<Record<string, unknown>>(sql, [...args])).rows[0];

describe("a STAFF member's database rights (RT-032)", () => {
  it("the ground: staff is STAFF of A1 only, and reads their own membership row under their own context", async () => {
    expect(await one("SELECT role, store_ids FROM merchant_members WHERE merchant_id = $1 AND user_id = $2", [A.merchant, PEOPLE.staff.id])).toEqual({ role: "STAFF", store_ids: [A.a1] });
    expect(staffCtx).toMatchObject({ kind: "merchant_user", userId: PEOPLE.staff.id, merchantIds: [A.merchant] });
    const seen = await asActor(db, staffCtx, async (c) => (await c.query("SELECT role FROM merchant_members WHERE user_id = $1", [PEOPLE.staff.id])).rows);
    expect(seen).toEqual([{ role: "STAFF" }]);
  });

  it("RT-032: staff cannot make their own membership OWNER of every store with a direct write", async () => {
    expect(await write(staffCtx, "UPDATE merchant_members SET role = 'OWNER', store_ids = NULL WHERE merchant_id = $1 AND user_id = $2 RETURNING role, store_ids",
      [A.merchant, PEOPLE.staff.id])).toBe("refused");
  });

  it("RT-032: staff cannot widen their own stores to the whole business with a direct write", async () => {
    expect(await write(staffCtx, "UPDATE merchant_members SET store_ids = NULL WHERE merchant_id = $1 AND user_id = $2 RETURNING role, store_ids",
      [A.merchant, PEOPLE.staff.id])).toBe("refused");
  });

  it("RT-032: staff cannot remove the owner with a direct write", async () => {
    expect(await write(staffCtx, "UPDATE merchant_members SET revoked_at = now() WHERE merchant_id = $1 AND user_id = $2 RETURNING role, revoked_at IS NOT NULL AS removed",
      [A.merchant, PEOPLE.owner.id])).toBe("refused");
  });

  it("RT-032: staff cannot add a member row for somebody else as OWNER with a direct write", async () => {
    expect(await write(staffCtx, "INSERT INTO merchant_members (merchant_id, user_id, role, store_ids, invited_by) VALUES ($1, $2, 'OWNER', NULL, $3) RETURNING role",
      [A.merchant, ALICE, PEOPLE.staff.id])).toBe("refused");
  });

  it("RT-032: staff cannot write an invite for a new OWNER with a direct write", async () => {
    expect(await write(staffCtx,
      `INSERT INTO merchant_invites (id, merchant_id, email_hash, email_masked, role, store_ids, invited_by, expires_at)
       VALUES ($1, $2, '\\x00'::bytea, 'a•••@rt.test', 'OWNER', NULL, $3, now() + interval '72 hours') RETURNING role, store_ids`,
      [randomUUID(), A.merchant, PEOPLE.staff.id])).toBe("refused");
  });

  it("RT-032: staff cannot point the business's payments at another account with a direct write", async () => {
    expect(await one("SELECT count(*)::int AS n FROM stripe_accounts WHERE merchant_id = $1", [A.merchant])).toEqual({ n: 1 });
    expect(await write(staffCtx, "UPDATE stripe_accounts SET account_id = 'acct_rt_someone_else', updated_at = now() WHERE merchant_id = $1 RETURNING account_id", [A.merchant])).toBe("refused");
  });

  it.each(["SUSPENDED", "READY_FOR_REVIEW"] as const)("RT-032: staff cannot put a store that is %s to LIVE with a direct write", async (from) => {
    const before = await one("SELECT status FROM stores WHERE id = $1", [A.a1]);
    await db.owner.query("UPDATE stores SET status = $2, version = version + 1 WHERE id = $1", [A.a1, from]);
    try {
      expect(await write(staffCtx, "UPDATE stores SET status = 'LIVE', version = version + 1 WHERE id = $1 RETURNING status", [A.a1])).toBe("refused");
    } finally {
      await db.owner.query("UPDATE stores SET status = $2, version = version + 1 WHERE id = $1", [A.a1, before?.["status"]]);
    }
  });

  it("RT-032: staff cannot change the status of the sibling store they have no role in with a direct write", async () => {
    expect(await one("SELECT merchant_id FROM stores WHERE id = $1", [A.a2])).toEqual({ merchant_id: A.merchant });
    expect(await write(staffCtx, "UPDATE stores SET status = 'RETIRED', version = version + 1 WHERE id = $1 RETURNING status", [A.a2])).toBe("refused");
  });
});

describe("what the review of these rules found (RT-032)", () => {
  const as = async (userId: string) => merchantDbContext(await actorOf(db, userId));

  it("RT-032: a manager limited to one store cannot write an invite for every store, or for a sibling store, but can for their own", async () => {
    const invite = async (stores: string[] | null) => write(await as(PEOPLE.manager.id),
      `INSERT INTO merchant_invites (id, merchant_id, email_hash, email_masked, role, store_ids, invited_by, expires_at)
       VALUES ($1, $2, '\\x01'::bytea, 'a•••@rt.test', 'STAFF', $4, $3, now() + interval '72 hours') RETURNING role`, [randomUUID(), A.merchant, PEOPLE.manager.id, stores]);
    expect([await invite(null), await invite([A.a2]), await invite([A.a1, A.a2])]).toEqual(["refused", "refused", "refused"]);
    expect(await invite([A.a1])).toMatch(/^wrote 1/);
  });

  it("RT-032: an owner of one business who is only staff in another cannot move a member there as OWNER", async () => {
    await db.owner.query("INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ($1, $2, 'STAFF')", [B.merchant, PEOPLE.owner.id]);
    try {
      expect(await write(await as(PEOPLE.owner.id), "UPDATE merchant_members SET merchant_id = $1, role = 'OWNER', store_ids = NULL WHERE merchant_id = $2 AND user_id = $3 RETURNING role",
        [B.merchant, A.merchant, PEOPLE.staff.id])).toBe("refused");
    } finally { await db.owner.query("DELETE FROM merchant_members WHERE merchant_id = $1 AND user_id = $2", [B.merchant, PEOPLE.owner.id]); }
  });

  it.each(["ADMIN", "PAYMENTS_RESTRICTED"])("RT-032: a pause made for %s cannot be relabelled as the restaurant's own and then lifted", async (reason) => {
    const before = await one("SELECT status, pause_reason FROM stores WHERE id = $1", [A.a1]);
    await db.owner.query("UPDATE stores SET status = 'PAUSED', pause_reason = $2, version = version + 1 WHERE id = $1", [A.a1, reason]);
    try {
      expect(await write(await as(PEOPLE.owner.id), "UPDATE stores SET pause_reason = 'MANUAL', version = version + 1 WHERE id = $1 RETURNING pause_reason", [A.a1])).toBe("refused");
      expect(await write(await as(PEOPLE.owner.id), "UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1 RETURNING status", [A.a1])).toBe("refused");
    } finally { await db.owner.query("UPDATE stores SET status = $2, pause_reason = $3, version = version + 1 WHERE id = $1", [A.a1, before?.["status"], before?.["pause_reason"]]); }
  });
});

describe("an order's own facts (RT-021, ADR-007)", () => {
  it("RT-021: neither its customer nor its restaurant can end an accepted order, bring one back, or change its price, payment or store with a direct write", async () => {
    const h = harness(db);
    const paid = await guestReadyToPay(h, 977);
    await deliver(h, h.mock.simulateConfirm(paid.clientSecret, "authorize"));
    const id = (await orderFor(db.owner, paid.checkoutId))?.id ?? "";
    const guest: DbActorContext = { kind: "guest", guestCartIds: [paid.cartId] };
    const owner = merchantDbContext(await actorOf(db, PEOPLE.owner.id));
    const set = (ctx: DbActorContext, change: string) => write(ctx, `UPDATE orders SET ${change}, version = version + 1 WHERE id = $1 RETURNING fulfillment_status`, [id]);
    // Placed: the customer may call it off, the restaurant may answer it, and that is all.
    expect([await set(guest, "fulfillment_status = 'CANCELED'"), await set(owner, "fulfillment_status = 'ACCEPTED', accepted_at = now()")].every((a) => a.startsWith("wrote 1"))).toBe(true);
    const never = ["fulfillment_status = 'EXPIRED'", "accepted_at = now()", "total_cents = total_cents + 1, subtotal_cents = subtotal_cents + 1", "payment_status = 'CAPTURED'", `store_id = '${B.store}'`];
    for (const change of never) for (const ctx of [guest, owner]) expect([change, await set(ctx, change)]).toEqual([change, "refused"]);
    for (const change of ["fulfillment_status = 'ACCEPTED', accepted_at = now()", "fulfillment_status = 'REJECTED'", "total_cents = 1, subtotal_cents = 1", "refund_status = 'FULL'"]) expect([change, await set(guest, change)]).toEqual([change, "refused"]);
    await db.owner.query("UPDATE orders SET fulfillment_status = 'ACCEPTED', accepted_at = now(), version = version + 1 WHERE id = $1", [id]);
    for (const change of ["fulfillment_status = 'CANCELED'", "fulfillment_status = 'REJECTED'", "fulfillment_status = 'PLACED'", "total_cents = 1, subtotal_cents = 1"]) {
      for (const ctx of [guest, owner]) expect([change, await set(ctx, change)]).toEqual([change, "refused"]);
    }
    expect(await set(owner, "fulfillment_status = 'PREPARING'")).toMatch(/^wrote 1/);
    // The records beside it: the customer writes none of the restaurant's, and a refund isn't for staff.
    const staff = merchantDbContext(await actorOf(db, PEOPLE.staff.id));
    const refund = `INSERT INTO refunds (id, payment_id, order_id, amount_cents, allocation, responsibility, reason, requested_by_kind, status, effect_key)
      SELECT gen_random_uuid(), p.id, p.order_id, 100, '{}', 'RESTAURANT', 'OTHER', 'MERCHANT', 'APPROVED', 'rt-refund' FROM payments p WHERE p.order_id = $1 RETURNING id`;
    expect([await write(guest, refund, [id]), await write(staff, refund, [id])]).toEqual(["refused", "refused"]);
    // Its own order with somebody else's payment: no role may write that pair, the owner and the worker included.
    const elsewhere = await guestReadyToPay(h, 978);
    await deliver(h, h.mock.simulateConfirm(elsewhere.clientSecret, "authorize"));
    const other = (await orderFor(db.owner, elsewhere.checkoutId))?.id ?? "";
    const crossed = refund.replace("p.order_id, 100", `'${id}'::uuid, 100`).replace("'rt-refund'", "'rt-crossed'");
    await expect(write(owner, crossed, [other])).rejects.toThrow(/refunds_payment_of_order_fk/);
    await expect(db.owner.query(crossed, [other])).rejects.toThrow(/refunds_payment_of_order_fk/);
    expect(await write(owner, refund, [id])).toMatch(/^wrote 1/); // the ground: its own pair goes in
    const event = (type: string, kind: string) => `INSERT INTO order_events (order_id, type, dimension, actor_kind, occurred_at) VALUES ($1, '${type}', 'NOTE', '${kind}', now()) RETURNING type`;
    for (const [type, kind] of [["pos.submitted", "CUSTOMER"], ["order.accepted", "MERCHANT"], ["order.cancel_requested", "MERCHANT"]] as const) expect([type, await write(guest, event(type, kind), [id])]).toEqual([type, "refused"]);
    expect(await write(guest, event("order.cancel_requested", "CUSTOMER"), [id])).toMatch(/^wrote 1/);
    const removal = "INSERT INTO order_item_removals (order_id, order_item_id, quantity, removed_by, created_at) SELECT order_id, id, 1, $2, now() FROM order_items WHERE order_id = $1 LIMIT 1 RETURNING quantity";
    for (const ctx of [guest, owner]) expect(await write(ctx, removal, [id, PEOPLE.owner.id])).toBe("refused"); // accepted: too late for both
    await db.owner.query("INSERT INTO deliveries (id, order_id, attempt, provider, status, cost_cents, created_at) VALUES ('01890000-0000-7000-8000-0000000000d1', $1, 1, 'MERCHANT', 'ASSIGNED', 0, now())", [id]);
    expect(await write(guest, "INSERT INTO delivery_events (delivery_id, provider_event_id, status, occurred_at) VALUES ('01890000-0000-7000-8000-0000000000d1', 'rt', 'DELIVERED', now()) RETURNING status", [])).toBe("refused");
    for (const change of ["provider = 'UBER_DIRECT'", "billed_to = 'STORE'", "cost_cents = 1", "restaurant_extra_cents = 1", "courier_account_id = NULL"]) {
      for (const ctx of [guest, owner]) expect([change, await write(ctx, `UPDATE deliveries SET ${change}, version = version + 1 WHERE order_id = $1 RETURNING provider`, [id])]).toEqual([change, "refused"]);
    }
    // The money behind it: never called charged or given back, credited, or made up, by either of them.
    for (const ctx of [guest, owner]) {
      for (const change of ["status = 'CAPTURED'", "status = 'VOIDED'", "amount_captured_cents = 1", "amount_refunded_cents = 1", "application_fee_cents = 0"]) {
        expect([change, await write(ctx, `UPDATE payments SET ${change}, version = version + 1 WHERE order_id = $1 RETURNING status`, [id])]).toEqual([change, "refused"]);
      }
      for (const change of ["credit_cents = credit_cents + 1", "tip_cents = 0", "user_id = NULL", `merchant_id = '${B.merchant}'`, "accept_deadline_at = now()", "customer_name_for_pickup = 'x'"]) expect([change, await set(ctx, change)]).toEqual([change, "refused"]);
      expect(await write(ctx, "INSERT INTO orders (id, short_code, store_id, merchant_id) VALUES (gen_random_uuid(), 'RT1-AAA', $1, $2) RETURNING id", [A.a1, A.merchant])).toBe("refused");
      expect(await write(ctx, "INSERT INTO deliveries (id, order_id, attempt, provider, external_delivery_id, status) VALUES (gen_random_uuid(), $1, 9, 'UBER_DIRECT', 'x', 'REQUESTED') RETURNING id", [id])).toBe("refused");
    }
  });
});

describe("a session's own row (RT-032)", () => {
  const holders = [
    ["a signed-in customer", (): DbActorContext => ({ kind: "customer", userId: ALICE, actorKey: `user:${ALICE}` })],
    ["a request that presents the session cookie", (): DbActorContext => ({ kind: "anonymous", sessionHash })],
  ] as const;

  it("the ground: the session is a CUSTOMER one, last confirmed an hour ago", async () => {
    expect(await one("SELECT kind, recent_auth_at < now() - interval '59 minutes' AS old FROM web_sessions WHERE user_id = $1", [ALICE])).toEqual({ kind: "CUSTOMER", old: true });
  });

  it.each(holders)("RT-032: %s cannot make their own sign-in look fresh (recent_auth_at) with a direct write", async (_who, ctx) => {
    expect(await write(ctx(), "UPDATE web_sessions SET recent_auth_at = now() WHERE token_hash = decode($1, 'hex') RETURNING recent_auth_at > now() - interval '1 minute' AS fresh", [sessionHash])).toBe("refused");
  });

  it.each(holders)("RT-032: %s cannot turn their own session into another kind (ADMIN, MERCHANT) with a direct write", async (_who, ctx) => {
    expect(await write(ctx(), "UPDATE web_sessions SET kind = 'ADMIN' WHERE token_hash = decode($1, 'hex') RETURNING kind", [sessionHash])).toBe("refused");
    expect(await write(ctx(), "UPDATE web_sessions SET kind = 'MERCHANT' WHERE token_hash = decode($1, 'hex') RETURNING kind", [sessionHash])).toBe("refused");
  });

  it.each(holders)("RT-032: %s cannot hand their session to another person (user_id) with a direct write", async (_who, ctx) => {
    expect(await write(ctx(), "UPDATE web_sessions SET user_id = $2 WHERE token_hash = decode($1, 'hex') RETURNING user_id", [sessionHash, PEOPLE.owner.id])).toBe("refused");
  });
});
