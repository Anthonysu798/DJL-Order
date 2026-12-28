// The funnel on the staff page for credits (09 §6.2): eleven invitations brought to every state by the real code (checkout, kitchen,
// refund, the three jobs, a person's decision, an account deletion), then every figure of the three periods, who may read
// them, and that no person, order or id leaves the API. Real Postgres.
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { decideReferral, getReferralFunnel, prepareReferral, undoEarned, type AdminActor } from "@maple/core";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { growthWorld, type GrowthWorld } from "./growth.fixture.ts";

const ORIGIN = "http://localhost:3000";
const DAY = 86_400_000;
const NOTE = "Called Mei Lin on 416 555 0142, she says it is her sister";
interface Session { cookie: string; csrf: string }
const codes: { to: string; code: string }[] = [];
let w: GrowthWorld;
let app: ReturnType<typeof buildApp>;
type Funnel = Awaited<ReturnType<typeof getReferralFunnel>>;
let empty: Funnel;
let made: Awaited<ReturnType<typeof elevenInvitations>>;

const read = (days: "7" | "30" | "90", role: AdminActor["role"] = "ADMIN") => getReferralFunnel(w.admin, w.ops(role), { days });
const friend = async (code: string) => { await w.db.owner.query("DELETE FROM rate_limit_windows"); return w.friend(code); };
const decide = async (friendId: string, approve: boolean) => { const r = await w.referral(friendId); await decideReferral(w.admin, w.ops(), r.id, { approve, expected_version: r.version, note: "looked at it" }); };
const statusOf = async (friendId: string) => { const r = await w.referral(friendId); return r.reason ? `${r.status} ${r.reason}` : r.status; };

/** 49 days ago: one invitation, paid. Nine days ago: six, of which one was too small, one refunded in its week, one deleted, one
 *  refused by a person, one still waiting for a person and one paid and then refunded. Today: one joined, one in its week, one
 *  waiting for next month's budget, and one joined with somebody else's link. Five people invited somebody. */
async function elevenInvitations() {
  const first = await w.inviter();
  const old = await friend(first.code);
  await w.finished(old);
  await w.jobs();
  await w.days(7);
  await decide(old, true);
  await w.days(33);

  const small = await friend(first.code);
  await w.finished(small, { teas: 3 });
  const busy = await w.inviter();
  const [refused, refunded, waiting, deleted] = [await friend(busy.code), await friend(busy.code), await friend(busy.code), await friend(busy.code)];
  await w.finished(refused);
  const refundedOrder = await w.finished(refunded);
  await w.finished(waiting);
  await w.finished(deleted);
  const unlucky = await w.inviter();
  const undone = await friend(unlucky.code);
  const undoneOrder = await w.finished(undone);
  await w.jobs();
  await w.refund(refundedOrder, 100);
  await w.jobs();
  await w.erase(deleted); // eight days pass
  await w.jobs();
  await decide(undone, true);
  await w.refund(undoneOrder, 2938);
  await w.jobs();
  await w.jobs();
  await decide(refused, false);
  const open = await w.referral(waiting);
  await prepareReferral(w.admin, w.ops("OPS", 6), open.id, { expected_version: open.version, note: NOTE });
  await w.days(1);

  const today = await w.inviter();
  const alone = await friend((await w.inviter()).code);
  const [joined, inWeek, queued] = [await friend(today.code), await friend(today.code), await friend(today.code)];
  await w.finished(inWeek);
  await w.jobs();
  await w.db.owner.query("UPDATE growth_budget_months SET limit_cents = used_cents"); // no room left this month
  await w.finished(queued);
  await w.jobs();
  return { old, small, refused, refunded, waiting, deleted, undone, joined, inWeek, queued, alone };
}

beforeAll(async () => {
  w = await growthWorld();
  await w.db.owner.query("INSERT INTO growth_budget_months (month, limit_cents) SELECT date_trunc('month', $1::timestamptz AT TIME ZONE 'America/Toronto')::date, 20000 ON CONFLICT DO NOTHING", [w.h.clock.now()]);
  const services = buildServices({
    pool: w.h.deps.pool, groupPool: w.h.sys.pool, pepper: w.h.deps.tokenPepper, geocoder: { geocode: async () => null } as never, clock: w.h.clock,
    sender: { sendSignInCode: async (m) => { codes.push(m); }, sendStorePhoneCode: async (m) => { codes.push(m); } }, payments: w.h.mock, piiKey: w.h.deps.piiKey, webOrigin: ORIGIN, env: "ci",
    admin: { ...w.h.sys, requireMfa: false }, lineOf: async () => "MOBILE",
  });
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services });
  empty = await read("90");
  made = await elevenInvitations();
  expect(await Promise.all(Object.values(made).map(statusOf))).toEqual([
    "PAID", "REFUSED FOOD_TOO_LITTLE", "REFUSED STAFF", "REFUSED REFUNDED", "REVIEW", "REFUSED ACCOUNT_DELETED", "REVERSED REFUNDED", "JOINED", "ORDERED", "QUEUED", "JOINED",
  ]);
}, 300_000); // seventeen orders from cart to counter: more than one test's worth of time

afterAll(async () => { await w.db.dispose(); });

const get = (path: string, s: Session | null) => app.request(path, { method: "GET", headers: { Origin: ORIGIN, ...(s ? { cookie: s.cookie, "X-CSRF-Token": s.csrf } : {}) } });
async function signIn(email: string): Promise<Session> {
  await w.db.owner.query("DELETE FROM rate_limit_windows");
  const post = (path: string, body: unknown) => app.request(path, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": crypto.randomUUID() } });
  const { challenge_id } = (await (await post("/v1/auth/otp/start", { email, purpose: "SIGN_IN", locale: "en-CA" })).json()) as { challenge_id: string };
  const verify = await post("/v1/auth/otp/verify", { challenge_id, code: codes.at(-1)?.code ?? "", surface: "CUSTOMER" });
  expect(verify.status, email).toBe(204);
  const c = Object.fromEntries(verify.headers.getSetCookie().map((x) => { const p = x.split(";")[0] ?? ""; const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
  return { cookie: `__Host-maple_session=${c["__Host-maple_session"]}; __Host-maple_csrf=${c["__Host-maple_csrf"]}`, csrf: c["__Host-maple_csrf"] ?? "" };
}
/** Every key anywhere in the answer, once. */
const keysOf = (x: unknown): string[] => [...new Set(Array.isArray(x) ? x.flatMap(keysOf) : x && typeof x === "object" ? Object.entries(x).flatMap(([k, v]) => [k, ...keysOf(v)]) : [])].sort();
const step = (name: string, count: number, rate_bps: number | null, waiting: number, ended: number) => ({ step: name, count, rate_bps, waiting, ended });

/** Every step is the next one plus who still waits and who ended, and everybody who ended has a reason. */
function addsUp(f: Funnel) {
  f.steps.slice(1).forEach((s, i) => expect(s.count + s.waiting + s.ended, `${f.days} ${s.step}`).toBe(f.steps[i]?.count));
  expect(f.refused.reduce((n, r) => n + r.count, 0)).toBe(f.steps.reduce((n, s) => n + s.ended, 0));
}

describe("every figure", () => {
  it("before anybody was invited: four empty steps, no share, no money, nobody", () => {
    expect(empty).toMatchObject({
      days: 90, steps: [step("JOINED", 0, null, 0, 0), step("ORDER_COUNTED", 0, null, 0, 0), step("EARNED", 0, null, 0, 0), step("PAID", 0, null, 0, 0)],
      waiting_for_budget: 0, refused: [], undone: 0, money: { earned_cents: 0, waiting_cents: 0, paid_cents: 0, taken_back_cents: 0 }, inviters: { total: 0, one: 0, few: 0, many: 0, top: [] },
    });
  });

  it("90 days: all eleven, step by step, with why four ended, what was earned, paid and taken back", async () => {
    const f = await read("90");
    expect(f.steps).toEqual([step("JOINED", 11, null, 0, 0), step("ORDER_COUNTED", 8, 7273, 2, 1), step("EARNED", 4, 5000, 2, 2), step("PAID", 2, 5000, 1, 1)]);
    expect([f.waiting_for_budget, f.undone]).toEqual([1, 1]);
    expect(f.refused).toEqual([{ reason: "ACCOUNT_DELETED", count: 1 }, { reason: "FOOD_TOO_LITTLE", count: 1 }, { reason: "REFUNDED", count: 1 }, { reason: "STAFF", count: 1 }]);
    expect(f.money).toEqual({ earned_cents: 4000, waiting_cents: 1000, paid_cents: 2000, taken_back_cents: 1000 });
    expect(f.inviters).toEqual({ total: 5, one: 2, few: 3, many: 0, top: [
      { rank: 1, joined: 4, counted: 4, paid: 0, refused: 3, share_bps: 3636 }, { rank: 2, joined: 3, counted: 2, paid: 0, refused: 0, share_bps: 2727 },
      { rank: 3, joined: 2, counted: 1, paid: 1, refused: 1, share_bps: 1818 }, { rank: 4, joined: 1, counted: 1, paid: 1, refused: 0, share_bps: 909 },
      { rank: 5, joined: 1, counted: 0, paid: 0, refused: 0, share_bps: 909 },
    ] });
    expect(new Date(f.to).getTime() - new Date(f.from).getTime()).toBe(90 * DAY);
  });

  it("30 days: without the one from 49 days ago, and the shares are rounded to hundredths of a percent", async () => {
    const f = await read("30");
    expect(f.steps).toEqual([step("JOINED", 10, null, 0, 0), step("ORDER_COUNTED", 7, 7000, 2, 1), step("EARNED", 3, 4286, 2, 2), step("PAID", 1, 3333, 1, 1)]);
    expect([f.waiting_for_budget, f.undone, f.refused.length]).toEqual([1, 1, 4]);
    expect(f.money).toEqual({ earned_cents: 3000, waiting_cents: 1000, paid_cents: 1000, taken_back_cents: 1000 });
    expect(f.inviters).toMatchObject({ total: 5, one: 3, few: 2, many: 0 });
    expect(f.inviters.top.map((p) => [p.joined, p.counted, p.paid, p.refused, p.share_bps])).toEqual([[4, 4, 0, 3, 4000], [3, 2, 0, 0, 3000], [1, 1, 1, 0, 1000], [1, 0, 0, 0, 1000], [1, 0, 0, 1, 1000]]);
  });

  it("7 days: only today's four; a step with nobody before it has no share, and two inviters are too few for a list by place", async () => {
    const f = await read("7");
    expect(f.steps).toEqual([step("JOINED", 4, null, 0, 0), step("ORDER_COUNTED", 2, 5000, 2, 0), step("EARNED", 0, 0, 2, 0), step("PAID", 0, null, 0, 0)]);
    expect(f).toMatchObject({ waiting_for_budget: 1, undone: 0, refused: [], money: { earned_cents: 0, waiting_cents: 0, paid_cents: 0, taken_back_cents: 0 } });
    expect(f.inviters).toEqual({ total: 2, one: 1, few: 1, many: 0, top: [] });
  });

  it("each step is the next one plus who still waits and who ended, and the paid money is what the books say", async () => {
    for (const days of ["7", "30", "90"] as const) {
      addsUp(await read(days));
    }
    const books = await w.one<{ paid_cents: number; taken_back_cents: number }>(
      "SELECT (sum(available_delta_cents) FILTER (WHERE kind = 'EARN'))::int AS paid_cents, (-sum(available_delta_cents) FILTER (WHERE kind = 'CANCEL'))::int AS taken_back_cents FROM credit_entries WHERE source LIKE 'REFERRAL_%'");
    expect((await read("90")).money).toMatchObject(books);
  });

  it("reading changes nothing, and a reason this code doesn't know is counted as another reason", async () => {
    const count = () => w.one("SELECT (SELECT count(*) FROM audit_log) AS audit, (SELECT count(*) FROM credit_entries) AS entries, (SELECT sum(version) FROM referrals) AS versions");
    const before = await count();
    await read("90");
    expect(await count()).toEqual(before);
    await w.db.owner.query("UPDATE referrals SET refuse_reason = 'A_RULE_FROM_NEXT_YEAR' WHERE refuse_reason = 'STAFF'");
    try { expect((await read("90")).refused).toContainEqual({ reason: "OTHER", count: 1 }); } finally { await w.db.owner.query("UPDATE referrals SET refuse_reason = 'STAFF' WHERE refuse_reason = 'A_RULE_FROM_NEXT_YEAR'"); }
  });
});

describe("who may read it, and what leaves the API", () => {
  it("every staff role that may open the page reads the same numbers", async () => {
    const admin = await read("30", "ADMIN");
    for (const role of ["SUPPORT", "OPS", "FINANCE"] as const) expect(await read("30", role)).toEqual(admin);
  });

  it("404 for a stranger, a customer and a restaurant's owner; staff read it, and 404 again once the role is gone", async () => {
    const path = "/v1/admin/growth/funnel?days=30";
    for (const who of [null, await signIn("alice@test.maple"), await signIn("owner@chatime.test")]) {
      const res = await get(path, who);
      expect([res.status, await res.text()]).toEqual([404, expect.not.stringContaining("steps")]);
    }
    for (const email of ["admin@test.maple", "ops@test.maple", "support@test.maple"]) expect((await get(path, await signIn(email))).status, email).toBe(200);
    const ops = await signIn("ops@test.maple");
    await w.db.owner.query("UPDATE platform_roles SET revoked_at = now() WHERE user_id = (SELECT id FROM users WHERE email = 'ops@test.maple')");
    try { expect((await get(path, ops)).status).toBe(404); } finally { await w.db.owner.query("UPDATE platform_roles SET revoked_at = NULL WHERE user_id = (SELECT id FROM users WHERE email = 'ops@test.maple')"); }
  });

  it("the period is one of three, 30 days when it isn't said, and nothing else may be asked", async () => {
    const admin = await signIn("admin@test.maple");
    const plain = await get("/v1/admin/growth/funnel", admin);
    expect([plain.status, ((await plain.json()) as Funnel).days, plain.headers.get("cache-control")]).toEqual([200, 30, "no-store"]);
    for (const bad of ["days=14", "days=0", "days=30d", "days=30&inviter=1", "days=90&from=2020-01-01"]) expect((await get(`/v1/admin/growth/funnel?${bad}`, admin)).status, bad).toBe(400);
  });

  it("no person, order, invitation, code or note is in the answer: counts and amounts only", async () => {
    const res = await get("/v1/admin/growth/funnel?days=90", await signIn("support@test.maple"));
    const text = await res.text();
    const sent: unknown = JSON.parse(text);
    expect(sent).toEqual(await read("90", "SUPPORT"));
    expect(keysOf(sent)).toEqual([
      "count", "counted", "days", "earned_cents", "ended", "few", "from", "inviters", "joined", "many", "money", "one", "paid", "paid_cents", "rank", "rate_bps", "reason", "refused", "share_bps", "step", "steps",
      "taken_back_cents", "to", "top", "total", "undone", "waiting", "waiting_cents", "waiting_for_budget",
    ]);
    const known = await w.all<{ v: string }>(
      `SELECT id::text AS v FROM users UNION ALL SELECT email FROM users WHERE email IS NOT NULL UNION ALL SELECT display_name FROM users WHERE display_name IS NOT NULL
       UNION ALL SELECT id::text FROM referrals UNION ALL SELECT prepared_note FROM referrals WHERE prepared_note IS NOT NULL UNION ALL SELECT code FROM referral_codes
       UNION ALL SELECT id::text FROM orders UNION ALL SELECT short_code FROM orders UNION ALL SELECT customer_name_for_pickup FROM orders WHERE customer_name_for_pickup <> 'Deleted'`);
    expect(known.length).toBeGreaterThan(40);
    expect(known.map((k) => k.v)).toContain(NOTE);
    for (const k of known) expect(text, k.v).not.toContain(k.v);
    expect(text).not.toMatch(/@|\+1\d{10}|[0-9a-f]{8}-[0-9a-f]{4}-|_id"|email|name/iu);
  });
});

// Last, because these move the clock and write in the books.
describe("edges", () => {
  it("a period starts just after its first moment and includes now", async () => {
    const now = w.h.clock.now().getTime();
    const was = (await w.one<{ at: Date }>("SELECT joined_at AS at FROM referrals WHERE friend_id = $1", [made.alone])).at;
    const joinedAt = async (ms: number) => {
      await w.db.owner.query("UPDATE referrals SET joined_at = $2 WHERE friend_id = $1", [made.alone, new Date(ms)]);
      return [(await read("7")).steps[0]?.count, (await read("30")).steps[0]?.count];
    };
    try {
      expect(await joinedAt(now - 7 * DAY)).toEqual([3, 10]);
      expect(await joinedAt(now - 7 * DAY + 1)).toEqual([4, 10]);
      expect(await joinedAt(now)).toEqual([4, 10]);
      expect(await joinedAt(now + 1)).toEqual([3, 9]);
      expect(await joinedAt(now - 30 * DAY)).toEqual([3, 9]);
    } finally { await w.db.owner.query("UPDATE referrals SET joined_at = $2 WHERE friend_id = $1", [made.alone, was]); }
  });

  it("once the week is over the credit is earned, also while it waits for budget or for the job, and a refund then ends it there", async () => {
    w.h.clock.advance(8 * DAY); // and no job has run
    const late = await read("30");
    expect(late.steps.slice(2)).toEqual([step("EARNED", 5, 7143, 0, 2), step("PAID", 1, 2000, 3, 1)]);
    expect([late.waiting_for_budget, late.money.earned_cents, late.money.waiting_cents]).toEqual([1, 5000, 3000]);
    addsUp(late);

    const { id } = await w.one<{ id: string }>("SELECT order_id AS id FROM referrals WHERE friend_id = $1", [made.queued]);
    await w.refund(id, 100);
    await undoEarned(w.growth);
    expect(await statusOf(made.queued)).toBe("REFUSED REFUNDED");
    const after = await read("30");
    expect(after.steps.slice(2)).toEqual([step("EARNED", 5, 7143, 0, 2), step("PAID", 1, 2000, 2, 2)]);
    expect([after.waiting_for_budget, after.money.earned_cents, after.money.waiting_cents]).toEqual([0, 5000, 2000]);
    addsUp(after);
  });

  it("sums over 2^31 cents are read whole, with both people's entries once each", async () => {
    const before = (await read("90")).money;
    const big = 1_500_000_000;
    for (const [kind, cents] of [["EARN", big], ["CANCEL", -big]] as const) {
      await w.db.owner.query(
        `INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at)
         SELECT v.person, $2, $3, 0, v.source, r.id, 'test-big:' || $2 || ':' || v.source, $4 FROM referrals r, LATERAL (VALUES (r.inviter_id, 'REFERRAL_INVITER'), (r.friend_id, 'REFERRAL_FRIEND')) v (person, source) WHERE r.friend_id = $1`,
        [made.old, kind, cents, w.h.clock.now()]);
    }
    expect((await read("90")).money).toEqual({ ...before, paid_cents: before.paid_cents + 2 * big, taken_back_cents: before.taken_back_cents + 2 * big });
  });
});
