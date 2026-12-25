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
import { A, B, PEOPLE, actorOf, seededTwoStores } from "./rtTwoStores.fixture.ts";

const ALICE = "00000000-0000-7000-8000-000000000001"; // a customer of the seed, member of no restaurant
/** insufficient_privilege (grants, row-level security, guard triggers), raise_exception, check_violation. */
const SAYS_NO = new Set(["42501", "P0001", "23514"]);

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
