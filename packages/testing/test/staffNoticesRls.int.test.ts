// 0069 (09 §17): the row-level rules of the bell's two tables, on the logins the app really uses, and the 30-day sweep.
// Admin services see every row of every other table; here even they see only what is addressed to the person the
// transaction speaks for, by the role platform_roles holds for that person. A restaurant owner's own connection may
// announce its own store and nothing else. Over HTTP: staffNotices.int.test.ts.
import { randomUUID } from "node:crypto";
import { addStaffNotice, listStaffNotices, markStaffNoticesRead, STAFF_NOTICE_KEEP_MS, sweepStaffNotices } from "@maple/core";
import { applyActorContext } from "@maple/db";
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [ALICE, BOB, OWNER, ADMIN, OPS, SUPPORT, CHATIME, BOBA_LAB] = [id(1), id(2), id(3), id(5), id(6), id(7), id(100), id(101)];
const DENIED = /permission denied/;
const RLS = /row-level security/;
const clock = fixedClock("2026-12-21T15:00:00Z");

let db: TestDb;
let sys: pg.Pool;
let rw: pg.Pool;
const ids: Record<string, string> = {};

/** One transaction on a pool that speaks for `userId` (or for nobody); `fn`'s writes are kept. */
async function as<T>(pool: pg.Pool, userId: string | null, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    if (userId) await c.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  } finally {
    c.release();
  }
}
const seen = (userId: string | null) => as(sys, userId, async (c) => (await c.query<{ event_key: string }>("SELECT event_key FROM staff_notices ORDER BY event_key")).rows.map((r) => r.event_key));
const marks = (userId: string | null) => as(sys, userId, async (c) => (await c.query<{ n: number }>("SELECT count(*)::int AS n FROM staff_notice_reads")).rows[0]?.n);
const markAs = (userId: string, noticeKey: string, forUser = userId) => as(sys, userId, (c) => c.query("INSERT INTO staff_notice_reads (notice_id, user_id, read_at) VALUES ($1, $2, now())", [ids[noticeKey], forUser]));
async function plant(key: string, o: { roles?: string[]; user?: string; ageMs?: number }): Promise<void> {
  ids[key] = randomUUID();
  await db.owner.query("INSERT INTO staff_notices (id, kind, roles, user_id, target_key, event_key, created_at) VALUES ($1, $2, $3::text[], $4, 'OPS', $5, $6)",
    [ids[key], o.user ? "ROLE_YOURS" : "SWITCH_OFF", o.roles ?? [], o.user ?? null, key, new Date(clock.now().getTime() - (o.ageMs ?? 0))]);
}
const total = async (table = "staff_notices") => (await db.owner.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]?.n;

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  await db.owner.query("INSERT INTO platform_roles (user_id, role) VALUES ($1, 'OPS')", [BOB]); // a second person in a role
  [sys, rw] = [db.poolAs("app_system"), db.poolAs("app_rw")];
  await plant("for-admin", { roles: ["ADMIN"] });
  await plant("for-ops", { roles: ["OPS"] });
  await plant("for-ops-and-admin", { roles: ["OPS", "ADMIN"] });
  await plant("for-ops-person", { user: OPS });
  await plant("for-bob", { user: BOB });
}, 90_000);
afterAll(async () => { await db.dispose(); });

describe("0069 who reads a notice", () => {
  it("a transaction that speaks for nobody, or for someone without a staff role, sees no notice at all", async () => {
    expect(await total()).toBe(5);
    expect(await seen(null)).toEqual([]);
    expect(await seen(ALICE)).toEqual([]);
    expect(await seen(OWNER)).toEqual([]);
  });

  it("a person sees what is addressed to their role and to themselves, never a colleague's own or another role's", async () => {
    expect(await seen(OPS)).toEqual(["for-ops", "for-ops-and-admin", "for-ops-person"]);
    expect(await seen(BOB)).toEqual(["for-bob", "for-ops", "for-ops-and-admin"]);
    expect(await seen(ADMIN)).toEqual(["for-admin", "for-ops-and-admin"]);
    expect(await seen(SUPPORT)).toEqual([]);
  });

  it("neither the database nor the query takes the caller's word for the role", async () => {
    const keys = async (userId: string, role: "OPS" | "ADMIN") => {
      const wanted = new Map(Object.entries(ids).map(([key, value]) => [value, key]));
      return (await listStaffNotices({ pool: sys }, { userId, role }, { view: "ALL" })).notices.map((n) => wanted.get(n.id)).sort();
    };
    expect(await keys(OPS, "OPS")).toEqual(["for-ops", "for-ops-and-admin", "for-ops-person"]);
    expect(await keys(OPS, "ADMIN")).toEqual(["for-ops-and-admin", "for-ops-person"]); // a caller that claims ADMIN gets no admin notice
    await expect(markStaffNoticesRead({ pool: sys, clock }, { userId: OPS, role: "ADMIN" }, { ids: [ids["for-admin"] ?? ""] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await total("staff_notice_reads")).toBe(0);
  });

  it("read marks are a person's own, only on a notice they can see, and invisible to everyone else", async () => {
    expect((await markAs(OPS, "for-ops")).rowCount).toBe(1);
    await expect(markAs(OPS, "for-ops", BOB)).rejects.toThrow(RLS); // in a colleague's name
    await expect(markAs(OPS, "for-admin")).rejects.toThrow(RLS); // a notice that is not theirs
    await expect(markAs(OPS, "for-bob")).rejects.toThrow(RLS);
    await expect(as(sys, null, (c) => c.query("INSERT INTO staff_notice_reads (notice_id, user_id, read_at) VALUES ($1, $2, now())", [ids["for-ops"], BOB]))).rejects.toThrow(RLS);
    expect([await marks(OPS), await marks(BOB), await marks(ADMIN), await marks(null)]).toEqual([1, 0, 0, 0]);
    expect(await total("staff_notice_reads")).toBe(1);
  });

  it("a role that was taken away sees nothing, not even what was addressed to the person or their own read marks", async () => {
    expect((await markAs(BOB, "for-bob")).rowCount).toBe(1);
    await db.owner.query("UPDATE platform_roles SET revoked_at = now() WHERE user_id = $1", [BOB]);
    expect(await seen(BOB)).toEqual([]);
    expect(await marks(BOB)).toBe(0);
    expect((await listStaffNotices({ pool: sys }, { userId: BOB, role: "OPS" }, { view: "ALL" }))).toEqual({ notices: [], unread: 0, next: null });
    await expect(markAs(BOB, "for-ops")).rejects.toThrow(RLS);
    await db.owner.query("UPDATE platform_roles SET revoked_at = NULL WHERE user_id = $1", [BOB]);
    expect(await seen(BOB)).toEqual(["for-bob", "for-ops", "for-ops-and-admin"]);
  });

  it("nobody rewrites or deletes a notice or a read mark, whoever they speak for", async () => {
    for (const sql of ["UPDATE staff_notices SET roles = '{SUPPORT,OPS,FINANCE,ADMIN}'", "DELETE FROM staff_notices", "UPDATE staff_notice_reads SET user_id = user_id", "DELETE FROM staff_notice_reads"]) {
      for (const who of [OPS, ADMIN, null]) await expect(as(sys, who, (c) => c.query(sql)), sql).rejects.toThrow(DENIED);
    }
    expect([await total(), await total("staff_notice_reads")]).toEqual([5, 2]);
  });
});

describe("0069 what a restaurant's connection may do", () => {
  const owner = <T>(fn: (c: pg.PoolClient) => Promise<T>) => as(rw, null, async (c) => {
    await applyActorContext(c, { kind: "merchant_user", userId: OWNER, merchantIds: [CHATIME] });
    return fn(c);
  });
  const raw = (c: pg.PoolClient, over: Record<string, unknown>) => {
    const row = { kind: "STORE_SUBMITTED", roles: ["OPS", "ADMIN"], user_id: null, target_id: BOBA_LAB, target_key: null, actor_id: null, ...over };
    return c.query("INSERT INTO staff_notices (id, kind, roles, user_id, target_id, target_key, actor_id, event_key, created_at) VALUES (gen_random_uuid(), $1, $2::text[], $3, $4, $5, $6, $7, date_trunc('milliseconds', now()))",
      [row.kind, row.roles, row.user_id, row.target_id, row.target_key, row.actor_id, `owner:${randomUUID()}`]);
  };

  it("an owner announces their own store to the reviewers, once per event, and reads nothing back", async () => {
    const notice = { kind: "STORE_SUBMITTED", targetId: BOBA_LAB, eventKey: `store-submitted:${BOBA_LAB}:7`, now: clock.now() } as const;
    await owner(async (c) => { await addStaffNotice(c, notice); await addStaffNotice(c, notice); });
    await owner((c) => addStaffNotice(c, notice));
    expect((await db.owner.query("SELECT kind, roles, user_id, target_id, actor_id FROM staff_notices WHERE event_key = $1", [notice.eventKey])).rows)
      .toEqual([{ kind: "STORE_SUBMITTED", roles: ["OPS", "ADMIN"], user_id: null, target_id: BOBA_LAB, actor_id: null }]);
    for (const table of ["staff_notices", "staff_notice_reads"]) await expect(owner((c) => c.query(`SELECT 1 FROM ${table}`)), table).rejects.toThrow(DENIED);
    await expect(owner((c) => c.query("INSERT INTO staff_notice_reads (notice_id, user_id, read_at) VALUES ($1, $2, now())", [ids["for-ops"], OWNER]))).rejects.toThrow(DENIED);
    await expect(owner((c) => c.query("SELECT sweep_staff_notices(now())"))).rejects.toThrow(DENIED);
    expect((await seen(OPS)).filter((key) => key.startsWith("store-submitted"))).toHaveLength(1); // and the reviewers do see it
  });

  it("an owner can't announce another restaurant's store, another kind of event, another audience or a person", async () => {
    const other = (await db.owner.query<{ id: string }>("SELECT id FROM stores WHERE merchant_id <> $1 LIMIT 1", [CHATIME])).rows[0]?.id;
    expect(other).toBeDefined();
    const before = await total();
    for (const over of [{ target_id: other }, { target_id: randomUUID() }, { kind: "EXCEPTION_OPENED" }, { kind: "SWITCH_OFF", target_id: null, target_key: "orders.new" }, { roles: ["SUPPORT", "OPS", "FINANCE", "ADMIN"] },
      { roles: ["ADMIN"] }, { roles: [], user_id: ADMIN }, { actor_id: ADMIN }, { target_key: "ADMIN" }]) {
      await expect(owner((c) => raw(c, over)), JSON.stringify(over)).rejects.toThrow(RLS);
    }
    await expect(as(rw, null, (c) => raw(c, {}))).rejects.toThrow(RLS); // no owner at all
    expect((await owner((c) => raw(c, {}))).rowCount).toBe(1); // the same row is fine when everything is theirs
    expect(await total()).toBe((before ?? 0) + 1);
  });
});

describe("0069 retention", () => {
  it("the sweep deletes notices older than 30 days with their read marks, and nothing younger", async () => {
    await plant("old", { roles: ["OPS"], ageMs: STAFF_NOTICE_KEEP_MS + 1000 });
    await plant("old-own", { user: OPS, ageMs: 45 * 86_400_000 });
    await plant("day-29", { roles: ["OPS"], ageMs: 29 * 86_400_000 });
    await markAs(OPS, "old");
    await markAs(OPS, "day-29");
    const [notices, read] = [await total(), await total("staff_notice_reads")];
    expect(await sweepStaffNotices({ pool: sys, clock })).toBe(2);
    expect([await total(), await total("staff_notice_reads")]).toEqual([(notices ?? 0) - 2, (read ?? 0) - 1]);
    expect((await seen(OPS)).filter((key) => key.startsWith("old") || key === "day-29")).toEqual(["day-29"]);
    expect(await sweepStaffNotices({ pool: sys, clock })).toBe(0);
    clock.advance(2 * 86_400_000);
    expect(await sweepStaffNotices({ pool: sys, clock })).toBe(1); // day 31 now
  });
});
