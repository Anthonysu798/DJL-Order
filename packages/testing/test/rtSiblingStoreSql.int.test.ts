// RT-021 inside one merchant (specs/14 §4): a member whose `merchant_members.store_ids` names store A1 only must not
// reach sibling store A2's rows with plain SQL either. The API keeps them out in TypeScript (requireRole); this file asks
// the database alone, as role app_rw with exactly the context a signed-in request of that member runs under.
import { merchantDbContext } from "@maple/core";
import type { DbActorContext } from "@maple/db";
import { seedProfile } from "@maple/db/seed";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asActor } from "../src/db/testDb.ts";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, guestReadyToPay, harness, orderFor } from "./paymentsFlow.fixture.ts";
import { A, B, PEOPLE, actorOf, splitStores } from "./rtTwoStores.fixture.ts";

const id = (n: number): string => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
/** [table, which rows are A2's, a change the restaurant's own code makes through app_rw (versioned rows bump their version, 0010)]. */
type Table = readonly [name: string, rows: string, change: string];
const TABLES: readonly Table[] = [
  ["stores", "id = $1", "busy_extra_minutes = 30, version = version + 1"],
  ["orders", "store_id = $1", "kitchen_notes = 'rt', version = version + 1"],
  ["menu_versions", "store_id = $1 AND status = 'DRAFT'", "validation_report = '{\"rt\": 1}'"],
  ["pos_connections", "store_id = $1", "last_error = 'rt'"],
  ["store_drivers", "store_id = $1", "display_name = 'rt'"],
  ["merchant_devices", "store_id = $1", "label = 'rt'"],
  ["support_cases", "store_id = $1", "description = 'rt', version = version + 1"],
  ["store_hours", "store_id = $1", "closes_at = '23:59'"],
];
/** Rows seen or changed; text when the statement reached a row and something after row-level security stopped it. */
type Reach = number | string;
interface Reached { readonly select: Reach; readonly update: Reach; readonly delete: Reach }
const NOTHING: Reached = { select: 0, update: 0, delete: 0 };

let db: TestDb;
let who: Record<"staff" | "manager" | "stranger", DbActorContext>;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  // A real paid order of A1, then moved to A2: both stores are the same merchant, so only `store_id` tells them apart.
  const h = harness(db);
  const paid = await guestReadyToPay(h, 941);
  await deliver(h, h.mock.simulateConfirm(paid.clientSecret, "authorize"));
  const order = (await orderFor(db.owner, paid.checkoutId))?.id;
  if (!order) throw new Error("no order to move to A2");
  await splitStores(db);
  await db.owner.query("UPDATE orders SET store_id = $2, version = version + 1 WHERE id = $1", [order, A.a2]);
  // A LIVE store's row, hours and active menu are public by policy (0009 public_read). A store still being set up is
  // private, so every probe below is about the sibling rule alone.
  await db.owner.query("UPDATE stores SET status = 'DRAFT', version = version + 1 WHERE id = $1", [A.a2]);
  const one = (sql: string, args: unknown[]) => db.owner.query(sql, args);
  await one("INSERT INTO menu_versions (id, store_id, version_no, source, status, content_hash) VALUES ($1, $2, 9001, 'MANUAL', 'DRAFT', '\\x00') ON CONFLICT DO NOTHING", [id(990001), A.a2]);
  await one(`INSERT INTO pos_connections (id, store_id, provider, external_merchant_id, external_location_id, credentials_secret_ref, scopes, capabilities, status)
    VALUES ($1, $2, 'MOCK', 'rt-merchant', 'rt-location-a2', 'rt-ref', '{}', '{}', 'ACTIVE')`, [id(990002), A.a2]);
  await one("INSERT INTO store_drivers (id, store_id, display_name, phone_e164_enc, phone_hash, status, invited_by) VALUES ($1, $2, 'A2 driver', '\\x01', '\\x02', 'ACTIVE', $3)", [id(990003), A.a2, PEOPLE.owner.id]);
  await one("INSERT INTO merchant_devices (id, store_id, user_id, label, last_heartbeat_at) VALUES ($1, $2, $3, 'A2 counter', now())", [id(990004), A.a2, PEOPLE.owner.id]);
  await one("INSERT INTO support_cases (id, order_id, store_id, category, channel, description) VALUES ($1, $2, $3, 'OTHER', 'BOARD', 'A2 only')", [id(990005), order, A.a2]);
  const as = async (userId: string) => merchantDbContext(await actorOf(db, userId));
  who = { staff: await as(PEOPLE.staff.id), manager: await as(PEOPLE.manager.id), stranger: await as(B.owner) };
});
afterAll(async () => { await db.dispose(); });

/** One statement on its own savepoint, undone afterwards, so each probe meets the rows as they were. */
async function probe(c: Client, sql: string, args: unknown[]): Promise<Reach> {
  await c.query("SAVEPOINT probe");
  try {
    const r = await c.query<{ n: number }>(sql, args);
    return r.command === "SELECT" ? r.rows[0]?.n ?? 0 : r.rowCount ?? 0;
  } catch (error) {
    const code = (error as { code?: string }).code ?? "unknown";
    // 42501: no table privilege, or the row-level policy refused the new row. Nothing was read or changed.
    // Anything else (a foreign key, a guard trigger) fires only for a row the statement had already reached.
    return code === "42501" ? 0 : `reached a row, then stopped by ${code}`;
  } finally {
    await c.query("ROLLBACK TO SAVEPOINT probe");
  }
}

const reach = (ctx: DbActorContext, [table, where, set]: Table, storeId: string): Promise<Reached> => asActor(db, ctx, async (c) => ({
  select: await probe(c, `SELECT count(*)::int AS n FROM ${table} WHERE ${where}`, [storeId]),
  update: await probe(c, `UPDATE ${table} SET ${set} WHERE ${where}`, [storeId]),
  delete: await probe(c, `DELETE FROM ${table} WHERE ${where}`, [storeId]),
}));

describe("the ground under these probes", () => {
  it("A2 has rows in every probed table, and staff and manager run with the whole merchant as context (so the tests can fail)", async () => {
    for (const [table, where] of TABLES) {
      const { rows } = await db.owner.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`, [A.a2]);
      expect([table, (rows[0]?.n ?? 0) > 0]).toEqual([table, true]);
    }
    expect([(await actorOf(db, PEOPLE.staff.id)).roleFor(A.a2), (await actorOf(db, PEOPLE.manager.id)).roleFor(A.a2)]).toEqual([null, null]);
    expect(who.staff).toMatchObject({ kind: "merchant_user", merchantIds: [A.merchant] });
  });

  it.each(TABLES)("RT-021: an owner of another merchant reaches no row of A2 in %s", async (...table) => {
    expect(await reach(who.stranger, table, A.a2)).toEqual(NOTHING);
  });

  it("the probe is not blind: staff of A1 sees A1's own store row and hours", async () => {
    for (const table of TABLES.filter(([name]) => name === "stores" || name === "store_hours")) {
      expect((await reach(who.staff, table, A.a1)).select).toBeGreaterThan(0);
    }
  });
});

describe.each(["staff", "manager"] as const)("RT-021: %s limited to store A1, as raw SQL under app_rw", (member) => {
  it.each(TABLES)(`RT-021: ${member} of store A1 sees, changes and deletes 0 rows of sibling store A2 in %s`, async (...table) => {
    expect(await reach(who[member], table, A.a2)).toEqual(NOTHING);
  });

  it(`RT-021: ${member} of store A1 cannot give themselves the sibling store or a higher role in merchant_members`, async () => {
    const user = PEOPLE[member].id;
    const widened = await asActor(db, who[member], async (c) => ({
      all_stores: await probe(c, "UPDATE merchant_members SET store_ids = NULL WHERE merchant_id = $1 AND user_id = $2", [A.merchant, user]),
      add_a2: await probe(c, "UPDATE merchant_members SET store_ids = store_ids || $3::uuid WHERE merchant_id = $1 AND user_id = $2", [A.merchant, user, A.a2]),
      owner: await probe(c, "UPDATE merchant_members SET role = 'OWNER' WHERE merchant_id = $1 AND user_id = $2", [A.merchant, user]),
    }));
    expect(widened).toEqual({ all_stores: 0, add_a2: 0, owner: 0 });
  });
});
