// 0066 (SEC-013, 09 §1): what a session remembers about its device. Row-level security is the one of 0013: a person
// reaches their own sessions and nobody else's; the new columns are bounded, and forgotten when the session ends.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DbActorContext } from "../src/rls/index.ts";
import { tenantIds } from "./fixtures/tenantFixture.ts";
import { asActor, createTestDb, type TestDb } from "./fixtures/testDb.ts";

const A = tenantIds("a");
const B = tenantIds("b");
const customerA: DbActorContext = { kind: "customer", userId: A.customer, actorKey: `user:${A.customer}` };
const merchantA: DbActorContext = { kind: "merchant_user", userId: A.merchantUser, merchantIds: [A.merchant] };

let db: TestDb;
beforeAll(async () => { db = await createTestDb({ fixtures: true }); });
afterAll(async () => { await db.dispose(); });

describe("0066 session devices", () => {
  it("SEC-013: a person reads the device record of their own sessions and of nobody else's", async () => {
    const seen = (ctx: DbActorContext | null) => asActor(db, ctx, async (c) => (await c.query("SELECT user_agent, host(created_ip) AS ip FROM web_sessions ORDER BY 1")).rows);
    expect(await seen(customerA)).toEqual([{ user_agent: "Browser of customer a", ip: "203.0.113.10" }]);
    expect(await seen(merchantA)).toEqual([{ user_agent: "Browser of merchant a", ip: "203.0.113.11" }]);
    expect(await seen(null)).toEqual([]);
    expect((await db.owner.query("SELECT count(*)::int AS n FROM web_sessions WHERE user_agent LIKE '% b'")).rows).toEqual([{ n: 2 }]);
  });

  it("SEC-013: nobody ends or rewrites someone else's session, or opens one in another person's name", async () => {
    await asActor(db, customerA, async (c) => {
      expect((await c.query("UPDATE web_sessions SET revoked_at = now() WHERE user_id = $1", [B.customer])).rowCount).toBe(0);
      await expect(c.query(
        "INSERT INTO web_sessions (id, token_hash, user_id, kind, recent_auth_at, last_seen_at, expires_at, user_agent) VALUES (gen_random_uuid(), sha256('x'), $1, 'CUSTOMER', now(), now(), now() + interval '1 day', 'planted')",
        [B.customer])).rejects.toThrow(/row-level security/);
    });
    // 0068: what a session was opened with isn't for the request role to rewrite at all, its own included.
    await expect(asActor(db, customerA, (c) => c.query("UPDATE web_sessions SET user_agent = 'mine now' WHERE user_id = $1", [A.customer]))).rejects.toThrow(/permission denied/);
    expect((await db.owner.query("SELECT revoked_at, user_agent FROM web_sessions WHERE user_id = $1", [B.customer])).rows).toEqual([{ revoked_at: null, user_agent: "Browser of customer b" }]);
  });

  it("the browser name is at most 300 characters and the address must be one", async () => {
    const insert = (ua: string, ip: string) => asActor(db, customerA, (c) => c.query(
      "INSERT INTO web_sessions (id, token_hash, user_id, kind, recent_auth_at, last_seen_at, expires_at, user_agent, created_ip) VALUES (gen_random_uuid(), sha256('y'), $1, 'CUSTOMER', now(), now(), now() + interval '1 day', $2, $3)",
      [A.customer, ua, ip]));
    expect((await insert("u".repeat(300), "2001:db8::1")).rowCount).toBe(1);
    await expect(insert("u".repeat(301), "2001:db8::1")).rejects.toThrow(/web_sessions_user_agent_check/);
    await expect(insert("ok", "not-an-address")).rejects.toThrow(/invalid input syntax for type inet/);
  });

  it("ending a session forgets its browser and address in the same statement, whoever ends it", async () => {
    await asActor(db, customerA, async (c) => {
      const { rows } = await c.query("UPDATE web_sessions SET revoked_at = now() WHERE user_id = $1 RETURNING user_agent, created_ip", [A.customer]);
      expect(rows).toEqual([{ user_agent: null, created_ip: null }]);
    });
    await asActor(db, null, async (c) => {
      // What erase_person does (0065): it revokes every session of the person, so nothing of the device stays.
      await c.query("UPDATE web_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [B.merchantUser]);
      expect((await c.query("SELECT user_agent, created_ip FROM web_sessions WHERE user_id = $1", [B.merchantUser])).rows).toEqual([{ user_agent: null, created_ip: null }]);
    }, "app_system");
  });

  it("a session that is only seen again keeps its device record", async () => {
    await asActor(db, merchantA, async (c) => {
      const { rows } = await c.query("UPDATE web_sessions SET last_seen_at = now() WHERE user_id = $1 RETURNING user_agent", [A.merchantUser]);
      expect(rows).toEqual([{ user_agent: "Browser of merchant a" }]);
    });
  });
});
