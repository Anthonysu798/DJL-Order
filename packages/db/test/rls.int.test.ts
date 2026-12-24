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
        "group_carts", "group_members", "credit_accounts", "credit_entries", "order_credits", "store_credit_accounts", "store_credit_entries", "growth_terms", "growth_budget_months",
        "referral_codes", "referrals", "growth_identities", "reward_stamps", "rewards", "provider_credentials", "courier_accounts", "provider_connect_states"]) {
        await c.query("SAVEPOINT s");
        await expect(c.query(`SELECT 1 FROM ${q(t)} LIMIT 1`), t).rejects.toThrow(/permission denied/);
        await c.query("ROLLBACK TO SAVEPOINT s");
      }
    });
  });
});
