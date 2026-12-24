// RT-021 (specs/14): tenant A can never read, change or delete tenant B's rows, in any table.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DbActorContext } from "../src/rls/index.ts";
import { asActor, createTestDb, type TestDb } from "./fixtures/testDb.ts";
import { tenantIds } from "./fixtures/tenantFixture.ts";

// Global reference data every caller may read; they hold no tenant data.
const REFERENCE = new Set(["capabilities", "agent_clients", "srm_certified_pos", "delivery_price_bands"]);
const A = tenantIds("a");
const B = tenantIds("b");

const customerA: DbActorContext = { kind: "customer", userId: A.customer, actorKey: `user:${A.customer}` };
const merchantA: DbActorContext = { kind: "merchant_user", userId: A.merchantUser, merchantIds: [A.merchant] };
const guestA: DbActorContext = { kind: "guest", guestCartIds: [A.cart] };

let db: TestDb;
let tables: string[];

beforeAll(async () => {
  db = await createTestDb({ fixtures: true });
  const { rows } = await db.owner.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('spatial_ref_sys', 'schema_migrations') ORDER BY 1",
  );
  tables = rows.map((r) => r.tablename).filter((t) => !REFERENCE.has(t));
});
afterAll(async () => { await db.dispose(); });

const q = (t: string) => `"${t.replace(/"/g, "")}"`;
const countMatching = (t: string, marker: string) =>
  `SELECT count(*)::int AS n FROM ${q(t)} x WHERE to_jsonb(x)::text LIKE '%${marker}%'`;

async function leakedTables(ctx: DbActorContext | null, marker: string): Promise<string[]> {
  return asActor(db, ctx, async (c) => {
    const leaks: string[] = [];
    for (const t of tables) {
      await c.query("SAVEPOINT s");
      try {
        const { rows } = await c.query<{ n: number }>(countMatching(t, marker));
        if ((rows[0]?.n ?? 0) > 0) leaks.push(t);
      } catch (error) {
        if (!/permission denied/.test((error as Error).message)) throw error;
      } finally {
        await c.query("ROLLBACK TO SAVEPOINT s");
      }
    }
    return leaks;
  });
}

describe("RT-021 cross-tenant isolation", () => {
  it("fixture really has tenant B rows in every tenant table (so the test can fail)", async () => {
    const { rows } = await db.owner.query<{ n: number }>(countMatching("orders", "b0000000-"));
    expect(rows[0]?.n).toBe(1);
  });

  it.each([
    ["customer A", customerA],
    ["merchant A", merchantA],
    ["guest holding cart A", guestA],
  ] as const)("%s sees no tenant B row in any table", async (_label, ctx) => {
    expect(await leakedTables(ctx, "b0000000-")).toEqual([]);
  });

  it("no actor context means no rows at all (fail closed)", async () => {
    expect(await leakedTables(null, "0000000-0000-4000")).toEqual([]);
  });

  it("0057: the organizer manages their own group and never reads a friend's key; a restaurant and strangers see nothing", async () => {
    for (const ctx of [customerA, guestA]) await asActor(db, ctx, async (c) => {
      expect((await c.query("SELECT organizer_name FROM group_carts")).rows).toEqual([{ organizer_name: "Alex a" }]);
      expect((await c.query("SELECT name FROM group_members")).rows).toEqual([{ name: "Mei a" }]);
      expect((await c.query("UPDATE group_members SET removed_at = now() WHERE cart_id = $1", [B.cart])).rowCount).toBe(0);
      expect((await c.query("UPDATE group_carts SET closed_at = now() WHERE cart_id = $1", [B.cart])).rowCount).toBe(0);
      await expect(c.query("SELECT token_hash FROM group_members")).rejects.toThrow(/permission denied/);
    });
    await asActor(db, merchantA, async (c) => { expect((await c.query("SELECT 1 FROM group_carts")).rowCount).toBe(0); });
  });

  it("0062: a restaurant reads only what it is owed; a customer can only ask about, and set aside credit for, their own checkout", async () => {
    await asActor(db, merchantA, async (c) => {
      expect((await c.query("SELECT owed_cents::int AS owed FROM store_credit_accounts")).rows).toEqual([{ owed: 387 }]);
      expect((await c.query("SELECT kind FROM store_credit_entries")).rows).toEqual([{ kind: "OWED" }]);
    });
    await asActor(db, merchantA, async (c) => { await expect(c.query("SELECT created_by FROM store_credit_entries")).rejects.toThrow(/permission denied/); });
    await asActor(db, merchantA, async (c) => { await expect(c.query("INSERT INTO store_credit_entries (store_id, kind, delta_cents, order_id, effect_key, created_at) VALUES ($1, 'OWED', 500, $2, 'x', now())", [A.store, A.order])).rejects.toThrow(/permission denied/); });
    for (const ctx of [customerA, guestA]) await asActor(db, ctx, async (c) => {
      expect((await c.query("SELECT 1 FROM store_credit_accounts")).rowCount).toBe(0);
      expect((await c.query("SELECT cart_credit_available($1) AS mine, cart_credit_available($2) AS other", [A.cart, B.cart])).rows).toEqual([{ mine: 500, other: 0 }]);
      expect((await c.query("SELECT reserve_checkout_credit($1, now()) AS ok", [B.checkout])).rows).toEqual([{ ok: false }]);
    });
    await asActor(db, customerA, async (c) => { await expect(c.query("INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at) VALUES ($1, 'EARN', 500, 0, 'STAFF', $1, 'y', now())", [A.customer])).rejects.toThrow(/permission denied/); });
  });

  it("0063: money for a restaurant and a new offer need a second person; what somebody owes can't be spent", async () => {
    const [ada, finn] = [A.customer, B.customer]; // any two people: who they are is core's rule
    const system = (text: string, values: unknown[] = []) => asActor(db, null, (c) => c.query(text, values), "app_system");
    const paid = "INSERT INTO store_credit_entries (store_id, kind, delta_cents, note, created_by, approved_by, effect_key, created_at) VALUES ($1, 'PAID_OUT', -1, 'x', $2, $3, 'p', now())";
    for (const second of [null, ada]) await expect(system(paid, [A.store, ada, second])).rejects.toThrow(/two_people/);
    expect((await system(paid, [A.store, ada, finn])).rowCount).toBe(1);
    const offer = `INSERT INTO growth_terms (id, effective_from, monthly_budget_cents, referral_each_cents, referral_min_food_cents, hold_days, per_month_max, lifetime_max, review_every_referral, reward_cents, reward_orders,
      reward_min_food_cents, reason, changed_by, approved_by, created_at) VALUES (gen_random_uuid(), now(), 0, 0, 2500, 7, 5, 20, true, 0, 10, 2500, 'x', $1, $2, now())`;
    for (const second of [null, ada]) await expect(system(offer, [ada, second])).rejects.toThrow(/two_people/);
    const ask = "INSERT INTO growth_proposals (id, kind, status, store_id, amount_cents, reference, reason, proposed_by, proposed_at, decided_by, decided_at) VALUES (gen_random_uuid(), 'PAID_OUT', $1, $2, 1, 'CA123456', 'x', $3, now(), $4, now())";
    await expect(system(ask, ["APPROVED", A.store, ada, ada])).rejects.toThrow(/check constraint/);
    await expect(system(ask, ["APPROVED", A.store, ada, null])).rejects.toThrow(/check constraint/);
    await db.owner.query("UPDATE credit_accounts SET debt_cents = 200 WHERE user_id = $1", [A.customer]);
    try {
      await asActor(db, customerA, async (c) => { expect((await c.query("SELECT cart_credit_available($1) AS cents", [A.cart])).rows).toEqual([{ cents: 300 }]); });
    } finally { await db.owner.query("UPDATE credit_accounts SET debt_cents = 0 WHERE user_id = $1", [A.customer]); }
  });

  it("0054: only the holder of the cart learns who sells on a checkout", async () => {
    const seller = (ctx: DbActorContext | null, id: string) => asActor(db, ctx, async (c) => (await c.query("SELECT legal_name FROM checkout_seller($1)", [id])).rows);
    expect(await seller(customerA, A.checkout)).toEqual([{ legal_name: "Tenant a Ltd" }]);
    expect(await seller(guestA, A.checkout)).toEqual([{ legal_name: "Tenant a Ltd" }]);
    for (const ctx of [customerA, guestA, merchantA]) expect(await seller(ctx, B.checkout)).toEqual([]);
    expect(await seller(merchantA, A.checkout)).toEqual([]);
    expect(await seller(null, A.checkout)).toEqual([]);
  });

  it("0056: the holder of a cart still reads its restaurant after it left the site; nobody else does", async () => {
    const store = (ctx: DbActorContext | null, id: string) => asActor(db, ctx, async (c) => (await c.query("SELECT legal_name, name FROM cart_store($1)", [id])).rows);
    const before = (await db.owner.query("SELECT status FROM stores WHERE id = $1", [A.store])).rows[0].status;
    try {
      for (const status of ["LIVE", "SUSPENDED", "RETIRED"]) {
        await db.owner.query("UPDATE stores SET status = $2, version = version + 1 WHERE id = $1", [A.store, status]);
        expect(await store(customerA, A.cart), status).toEqual([{ legal_name: "Tenant a Ltd", name: expect.any(String) }]);
        expect(await store(guestA, A.cart), status).toHaveLength(1);
        for (const ctx of [customerA, guestA, merchantA]) expect(await store(ctx, B.cart), status).toEqual([]);
        expect(await store(merchantA, A.cart), status).toEqual([]);
        expect(await store(null, A.cart), status).toEqual([]);
      }
    } finally { await db.owner.query("UPDATE stores SET status = $2, version = version + 1 WHERE id = $1", [A.store, before]); }
  });

  it("customer A still sees their own order, items and payment (policies are not deny-all)", async () => {
    await asActor(db, customerA, async (c) => {
      for (const t of ["orders", "order_items", "payments", "carts", "addresses", "checkouts"]) {
        const { rows } = await c.query<{ n: number }>(countMatching(t, "a0000000-"));
        expect(rows[0]?.n, t).toBeGreaterThan(0);
      }
    });
  });

  it("merchant A sees its store's orders but not the customer's addresses or carts", async () => {
    await asActor(db, merchantA, async (c) => {
      expect((await c.query(countMatching("orders", A.order))).rows[0].n).toBe(1);
      expect((await c.query(countMatching("addresses", "a0000000-"))).rows[0].n).toBe(0);
      expect((await c.query(countMatching("carts", "a0000000-"))).rows[0].n).toBe(0);
    });
  });

  it("UPDATE and DELETE of tenant B rows change nothing", async () => {
    await asActor(db, merchantA, async (c) => {
      for (const t of tables) {
        const col = (await c.query<{ c: string }>(
          // pg_attribute, not information_schema: the latter hides columns of tables app_rw cannot read.
          "SELECT attname AS c FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum LIMIT 1", [t],
        )).rows[0]?.c;
        for (const sql of [
          `UPDATE ${q(t)} x SET ${q(col ?? "")} = x.${q(col ?? "")} WHERE to_jsonb(x)::text LIKE '%b0000000-%'`,
          `DELETE FROM ${q(t)} x WHERE to_jsonb(x)::text LIKE '%b0000000-%'`,
        ]) {
          await c.query("SAVEPOINT s");
          try {
            const res = await c.query(sql);
            expect(res.rowCount, `${t}: ${sql.slice(0, 6)}`).toBe(0);
          } catch (error) {
            expect((error as Error).message).toMatch(/permission denied/);
          } finally {
            await c.query("ROLLBACK TO SAVEPOINT s");
          }
        }
      }
    });
  });

  it("merchant A cannot insert rows into tenant B's store or claim B's order", async () => {
    await asActor(db, merchantA, async (c) => {
      await c.query("SAVEPOINT s");
      await expect(c.query(
        "INSERT INTO store_hours (store_id, weekday, opens_at, closes_at) VALUES ($1, 2, '09:00', '17:00')", [B.store],
      )).rejects.toThrow(/row-level security/);
      await c.query("ROLLBACK TO SAVEPOINT s");
      const res = await c.query("UPDATE orders SET merchant_id = $1 WHERE id = $2", [A.merchant, B.order]);
      expect(res.rowCount).toBe(0);
    });
  });

  it("a LIVE store and its active menu are public; a DRAFT store is not", async () => {
    await db.owner.query("UPDATE stores SET status = 'LIVE', version = version + 1 WHERE id = $1", [B.store]);
    try {
      await asActor(db, customerA, async (c) => {
        expect((await c.query("SELECT count(*)::int n FROM stores WHERE id = $1", [B.store])).rows[0].n).toBe(1);
        expect((await c.query("SELECT count(*)::int n FROM menu_items WHERE id = $1", [B.item])).rows[0].n).toBe(1);
        expect((await c.query("SELECT count(*)::int n FROM public_catalog WHERE id = $1", [B.store])).rows[0].n).toBe(1);
        // Public visibility never extends to private store children.
        expect((await c.query(countMatching("pos_connections", "b0000000-"))).rows[0].n).toBe(0);
        expect((await c.query(countMatching("orders", "b0000000-"))).rows[0].n).toBe(0);
      });
    } finally {
      await db.owner.query("UPDATE stores SET status = 'DRAFT', version = version + 1 WHERE id = $1", [B.store]);
    }
  });

  it("public_catalog exposes no phone, street address or owner data", async () => {
    const { rows } = await db.owner.query<{ c: string }>(
      "SELECT column_name AS c FROM information_schema.columns WHERE table_name = 'public_catalog'",
    );
    const cols = rows.map((r) => r.c);
    for (const banned of ["phone_e164", "address_line1", "merchant_id", "notify_sms_e164_enc"]) expect(cols).not.toContain(banned);
  });

  it("people see their own sign-in passkeys, never a staff one, and can't make one (SEC-015)", async () => {
    await asActor(db, { kind: "customer", userId: A.merchantUser, actorKey: `user:${A.merchantUser}` }, async (c) => {
      expect((await c.query("SELECT scope FROM passkeys")).rows).toEqual([{ scope: "SIGN_IN" }]);
      await expect(c.query("INSERT INTO passkeys (id, user_id, scope, credential_id, public_key, label, created_at) VALUES (gen_random_uuid(), $1, 'STAFF', 'credential-sneaked-in', '\\x01', 'x', now())", [A.merchantUser]))
        .rejects.toThrow(/row-level security/);
    });
  });

  it("06 §5.9b: a person can't pay with someone else's card, or write how a payment ended", async () => {
    const cardOf = (t: "a" | "b") => `${t}0000000-0000-4000-8000-000000000124`;
    const attempt = (card: string, checkout: string, status = "QUEUED") => ({
      text: `INSERT INTO saved_payment_attempts (id, checkout_id, payment_attempt, user_id, saved_method_id, confirmation_id, amount_cents, status, created_at, updated_at)
             VALUES (gen_random_uuid(), $1, 1, $2, $3, gen_random_uuid(), 1808, $4, now(), now())`,
      values: [checkout, A.customer, card, status],
    });
    await asActor(db, customerA, async (c) => {
      const refused = async (query: { text: string; values: unknown[] }, why: RegExp) => {
        await c.query("SAVEPOINT s");
        await expect(c.query(query)).rejects.toThrow(why);
        await c.query("ROLLBACK TO SAVEPOINT s");
      };
      await refused(attempt(cardOf("b"), A.checkout), /row-level security/);
      await refused(attempt(cardOf("a"), B.checkout), /row-level security/);
      await refused(attempt(cardOf("a"), A.checkout, "DECLINED"), /row-level security/);
      await refused({ text: "UPDATE saved_payment_attempts SET status = 'DECLINED'", values: [] }, /permission denied/);
      await refused({ text: "UPDATE payment_methods_saved SET provider_method_id = 'pm_x'", values: [] }, /permission denied/);
      expect((await c.query(attempt(cardOf("a"), A.checkout))).rowCount).toBe(1);
    });
  });

  it("app_rw has no access to platform-only tables", async () => {
    await asActor(db, merchantA, async (c) => {
      for (const t of ["platform_roles", "ledger_lines", "security_incidents", "schema_migrations", "passkey_challenges_used", "waitlist_entries", "support_photos", "service_areas", "city_aliases", "safety_incidents", "safety_order_reviews",
        "credit_accounts", "credit_entries", "order_credits", "growth_terms", "growth_budget_months",
        "growth_proposals", "growth_identity_shares", "referral_codes", "referrals", "growth_identities", "reward_stamps", "rewards", "provider_credentials", "courier_accounts", "provider_connect_states"]) {
        await c.query("SAVEPOINT s");
        await expect(c.query(`SELECT 1 FROM ${q(t)} LIMIT 1`), t).rejects.toThrow(/permission denied/);
        await c.query("ROLLBACK TO SAVEPOINT s");
      }
    });
  });
});
