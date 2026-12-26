// The console's bell over HTTP (09 §17): a stored inbox. Each role sees what is addressed to it, read marks are each
// person's own, an id that is not the caller's answers 404 and marks nothing, and the use cases that make an event
// leave exactly one notice for it. The row-level rules and the 30-day sweep are in staffNoticesRls.int.test.ts.
import { randomUUID } from "node:crypto";
import { addStaffNotice, inSystemTx, openCaseItem, openException } from "@maple/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openConsole, OWNER_EMAIL, STAFF, type Console, type Session } from "./adminConsole.fixture.ts";
import { deliver, guestReadyToPay, harness, orderFor } from "./paymentsFlow.fixture.ts";

const NOTICES = "/v1/admin/notices";
const STORE = "00000000-0000-7000-8000-000000000101";
const REASON = "Agreed on the morning call";
const MINUTE = 60_000;
/** The wire shape of contracts/admin/notices.ts (this package does not depend on @maple/contracts). */
interface Item { id: string; kind: string; created_at: string; read: boolean; target_id: string | null; target_key: string | null; order_id: string | null; short_code: string | null; store_name: string | null; exception_type: string | null; case_category: string | null; urgent: boolean }
interface Page { notices: Item[]; unread: number; next: string | null }
const KEYS = ["case_category", "created_at", "exception_type", "id", "kind", "order_id", "read", "short_code", "store_name", "target_id", "target_key", "urgent"];

let k: Console;
let admin: Session, ops: Session, support: Session, finance: Session;
beforeAll(async () => {
  k = await openConsole();
  [admin, ops, support, finance] = [await k.staffSignIn(STAFF.admin.email), await k.staffSignIn(STAFF.ops.email), await k.staffSignIn(STAFF.support.email), await k.staffSignIn(STAFF.finance.email)];
}, 90_000);
afterAll(async () => { await k.dispose(); });

const page = async (s: Session, query = ""): Promise<Page> => {
  const res = await k.call(s, "GET", `${NOTICES}${query}`);
  expect(res.status, await res.clone().text()).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const body = (await res.json()) as Page;
  expect(Object.keys(body).sort()).toEqual(["next", "notices", "unread"]);
  for (const one of body.notices) expect(Object.keys(one).sort()).toEqual(KEYS); // nothing else rides along: no name, no words, no audience
  return body;
};
const kinds = async (s: Session, query = "") => (await page(s, query)).notices.map((n) => n.kind);
const mark = (s: Session | null, body: unknown) => k.call(s, "POST", `${NOTICES}/read`, body);
const stored = async (where: string, params: unknown[] = []) => (await k.db.owner.query(
  `SELECT kind, roles, user_id, target_id, target_key, actor_id FROM staff_notices WHERE ${where} ORDER BY created_at, kind`, params)).rows as Record<string, unknown>[];
const count = async (from: string, params: unknown[] = []) => (await k.db.owner.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${from}`, params)).rows[0]?.n;
const reads = (userId: string) => count("staff_notice_reads WHERE user_id = $1", [userId]);
let planted = 0;
/** A notice as a writer would have left it, `ago` ms before now. */
async function plant(o: { kind: string; roles?: string[]; user?: string; target?: string; key?: string; actor?: string; ago?: number }): Promise<string> {
  const id = randomUUID();
  await k.db.owner.query("INSERT INTO staff_notices (id, kind, roles, user_id, target_id, target_key, actor_id, event_key, created_at) VALUES ($1, $2, $3::text[], $4, $5, $6, $7, $8, $9)",
    [id, o.kind, o.roles ?? [], o.user ?? null, o.target ?? (o.key ? null : randomUUID()), o.key ?? null, o.actor ?? null, `test:${++planted}`, new Date(k.clock.now().getTime() - (o.ago ?? 0))]);
  return id;
}
const everyone = ["SUPPORT", "OPS", "FINANCE", "ADMIN"];

describe("09 §17 the bell's inbox", () => {
  let store: string, staffOnly: string, problem: string, mine: string, fee: string;

  it("each role sees what is addressed to it or to that person, newest first, and nothing else", async () => {
    store = await plant({ kind: "STORE_SUBMITTED", roles: ["OPS", "ADMIN"], target: STORE, ago: 5 * MINUTE });
    staffOnly = await plant({ kind: "STAFF_GRANTED", roles: ["ADMIN"], target: STAFF.ops.id, key: "OPS", ago: 4 * MINUTE });
    problem = await plant({ kind: "EXCEPTION_OPENED", roles: everyone, ago: 3 * MINUTE });
    mine = await plant({ kind: "ROLE_YOURS", user: STAFF.support.id, key: "SUPPORT", ago: 2 * MINUTE });
    fee = await plant({ kind: "FEE_PROPOSED", roles: ["FINANCE", "ADMIN"], ago: MINUTE });
    const ids = async (s: Session) => (await page(s)).notices.map((n) => n.id);
    expect(await ids(admin)).toEqual([fee, problem, staffOnly, store]);
    expect(await ids(ops)).toEqual([problem, store]);
    expect(await ids(support)).toEqual([mine, problem]);
    expect(await ids(finance)).toEqual([fee, problem]);
    expect((await page(admin)).unread).toBe(4);
    const name = (await k.db.owner.query<{ name: string }>("SELECT name FROM stores WHERE id = $1", [STORE])).rows[0]?.name;
    expect((await page(ops)).notices[1]).toEqual({
      id: store, kind: "STORE_SUBMITTED", created_at: new Date(k.clock.now().getTime() - 5 * MINUTE).toISOString(), read: false, target_id: STORE, target_key: null,
      order_id: null, short_code: null, store_name: name, exception_type: null, case_category: null, urgent: false,
    });
    expect((await page(admin)).notices[2]).toMatchObject({ target_id: STAFF.ops.id, target_key: "OPS", store_name: null }); // no name, no email
  });

  it("without a staff role, without the second step or without a session there is nothing at this address", async () => {
    const owner = await k.emailSignIn(OWNER_EMAIL);
    const halfway = await k.emailSignIn(STAFF.ops.email);
    for (const s of [owner, halfway, null]) {
      expect((await k.call(s, "GET", NOTICES)).status).toBe(404);
      expect((await mark(s, { ids: [problem] })).status).toBe(404);
    }
    expect(await count("staff_notice_reads")).toBe(0);
    for (const bad of ["?view=MINE", "?before=1", "?user_id=" + STAFF.admin.id, "?role=ADMIN"]) expect((await k.call(support, "GET", `${NOTICES}${bad}`)).status, bad).toBe(400);
  });

  it("read marks are each person's own, marking twice is marking once, and it is not on the audit log", async () => {
    const audited = await count("audit_log");
    const res = await mark(support, { ids: [problem, problem] });
    expect(res.status, await res.clone().text()).toBe(200);
    expect(await res.json()).toEqual({ marked: 1, unread: 1 });
    expect(await (await mark(support, { ids: [problem] })).json()).toEqual({ marked: 0, unread: 1 });
    expect((await page(support)).notices.map((n) => [n.id, n.read])).toEqual([[mine, false], [problem, true]]);
    for (const s of [ops, finance, admin]) expect((await page(s)).notices.find((n) => n.id === problem)?.read).toBe(false);
    expect(await kinds(support, "?view=UNREAD")).toEqual(["ROLE_YOURS"]);
    expect([await reads(STAFF.support.id), await count("staff_notice_reads")]).toEqual([1, 1]);
    expect(await count("audit_log")).toBe(audited);
  });

  it("an id addressed to someone else, or made up, answers 404 and marks nothing, not even the ids that were fine", async () => {
    for (const ids of [[mine, staffOnly], [staffOnly], [fee], [randomUUID()]]) {
      const res = await mark(support, { ids });
      expect(res.status, ids.join()).toBe(404);
      expect(await res.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
    }
    expect((await mark(ops, { ids: [mine] })).status).toBe(404); // a colleague's own notice
    expect((await mark(finance, { ids: [store] })).status).toBe(404);
    expect(await count("staff_notice_reads")).toBe(1);
    expect((await page(support)).unread).toBe(1);
    for (const bad of [{}, { ids: [] }, { ids: ["nope"] }, { all: true }, { ids: [problem], user_id: STAFF.ops.id }]) expect((await mark(support, bad)).status, JSON.stringify(bad)).toBe(400);
  });

  it("marking everything read stops at the newest notice the person had on screen", async () => {
    const seen = await plant({ kind: "SWITCH_OFF", roles: ["OPS", "ADMIN"], key: "orders.new", ago: 1000 });
    const since = await plant({ kind: "SWITCH_ON", roles: ["OPS", "ADMIN"], key: "orders.new" });
    const until = (await page(ops)).notices.find((n) => n.id === seen)?.created_at;
    const res = await mark(ops, { all: true, until });
    expect(await res.json()).toEqual({ marked: 3, unread: 1 });
    expect((await page(ops)).notices.map((n) => [n.id, n.read])).toEqual([[since, false], [seen, true], [problem, true], [store, true]]);
    expect((await page(admin)).unread).toBe(6); // nobody else's bell changed
    expect(await reads(STAFF.ops.id)).toBe(3);
  });

  it("pages hold 30, follow on without a gap or a repeat, and the unread count stops at 100", async () => {
    const base = k.clock.now().getTime() - 60 * MINUTE;
    // 35 notices for one person; every second pair shares its millisecond, so the page break has to go by id too.
    await k.db.owner.query(
      `INSERT INTO staff_notices (id, kind, user_id, target_key, event_key, created_at)
       SELECT gen_random_uuid(), 'ROLE_YOURS', $1, 'FINANCE', 'test:page:' || g, $2::timestamptz + (g / 2) * interval '1 second' FROM generate_series(1, 35) g`, [STAFF.finance.id, new Date(base)]);
    const first = await page(finance);
    expect(first.notices).toHaveLength(30);
    expect(first.unread).toBe(37);
    expect(first.next).toMatch(/^\d+\.[0-9a-f-]{36}$/);
    const second = await page(finance, `?before=${first.next}`);
    expect(second.notices).toHaveLength(7);
    expect(second.next).toBeNull();
    const all = [...first.notices, ...second.notices];
    expect(new Set(all.map((n) => n.id)).size).toBe(37);
    expect(all.map((n) => `${n.created_at} ${n.id}`)).toEqual(all.map((n) => `${n.created_at} ${n.id}`).sort().reverse());
    const gone = first.notices[0]?.id;
    expect((await mark(finance, { ids: [gone] })).status).toBe(200);
    const unread = await page(finance, "?view=UNREAD");
    expect(unread.notices.map((n) => n.id)).not.toContain(gone);
    expect(unread.unread).toBe(36);
    await k.db.owner.query(
      `INSERT INTO staff_notices (id, kind, user_id, target_key, event_key, created_at)
       SELECT gen_random_uuid(), 'ROLE_YOURS', $1, 'FINANCE', 'test:many:' || g, $2 FROM generate_series(1, 80) g`, [STAFF.finance.id, new Date(base)]);
    expect((await page(finance)).unread).toBe(100);
    expect((await page(admin)).unread).toBe(6);
  });

  it("a read the page makes by itself does not keep the session alive; a person's does", async () => {
    const before = (await k.rowOf(support)).last_seen_at;
    k.clock.advance(2 * MINUTE);
    expect((await k.call(support, "GET", NOTICES, undefined, { headers: { "X-Maple-Background": "1" } })).status).toBe(200);
    expect((await k.rowOf(support)).last_seen_at).toEqual(before);
    await page(support);
    expect((await k.rowOf(support)).last_seen_at).toEqual(k.clock.now());
  });
});

describe("09 §17 who leaves a notice", () => {
  it("a switch: the roles that work the switches hear which one and which way; the person who flipped it has nothing unread", async () => {
    const before = (await page(ops)).unread;
    const res = await k.call(ops, "PUT", "/v1/admin/capabilities/channel.claude", { scope_kind: "GLOBAL", scope_value: "*", enabled: false, reason: REASON });
    expect(res.status, await res.clone().text()).toBe(200);
    expect(await stored("target_key = 'channel.claude'")).toEqual([{ kind: "SWITCH_OFF", roles: ["OPS", "ADMIN"], user_id: null, target_id: null, target_key: "channel.claude", actor_id: STAFF.ops.id }]);
    expect((await page(ops)).notices[0]).toMatchObject({ kind: "SWITCH_OFF", target_key: "channel.claude", read: true });
    expect((await page(ops)).unread).toBe(before);
    expect((await page(admin)).notices[0]).toMatchObject({ kind: "SWITCH_OFF", read: false });
    for (const s of [support, finance]) expect(await kinds(s)).not.toContain("SWITCH_OFF");
  });

  it("a fee change: finance and admins hear that one waits for a decision", async () => {
    k.clock.advance(1000); // after the switch, so this is the newest for the roles that get both
    const body = { store_id: STORE, payer: "CUSTOMER", amount_cents: 150, effective_from: new Date(k.clock.now().getTime() + 20 * 86_400_000).toISOString(), effective_to: null, reason: REASON };
    const res = await k.call(finance, "POST", "/v1/admin/fee-policies/proposals", body);
    expect(res.status, await res.clone().text()).toBe(200);
    const [row] = await stored("kind = 'FEE_PROPOSED' AND actor_id IS NOT NULL");
    expect(row).toMatchObject({ roles: ["FINANCE", "ADMIN"], user_id: null, target_key: null, actor_id: STAFF.finance.id });
    expect(await count("fee_policy_proposals WHERE id = $1", [row?.["target_id"]])).toBe(1);
    expect((await page(finance)).notices[0]).toMatchObject({ kind: "FEE_PROPOSED", read: true });
    expect((await page(admin)).notices[0]).toMatchObject({ kind: "FEE_PROPOSED", read: false, target_id: row?.["target_id"] });
    expect((await page(admin)).notices[0]?.store_name).toEqual(expect.any(String));
    expect((await page(ops)).notices[0]?.kind).not.toBe("FEE_PROPOSED");
  });

  it("who is staff: admins hear of every change, the person hears of their own role, and a role taken away takes the bell with it", async () => {
    const staff = (path: string, body: unknown, method = "POST") => k.call(admin, method, `/v1/admin/staff${path}`, body);
    k.clock.advance(1000); // each change of staff at its own instant, so the order of the list is the order of events
    expect((await staff("", { email: "night.shift@example.test", role: "SUPPORT", reason: REASON })).status).toBe(200);
    const hire = (await k.db.owner.query<{ id: string }>("SELECT id FROM users WHERE email = 'night.shift@example.test'")).rows[0]?.id ?? "";
    expect(await stored("target_id = $1 OR user_id = $1", [hire])).toEqual([
      { kind: "ROLE_YOURS", roles: [], user_id: hire, target_id: null, target_key: "SUPPORT", actor_id: null },
      { kind: "STAFF_GRANTED", roles: ["ADMIN"], user_id: null, target_id: hire, target_key: "SUPPORT", actor_id: STAFF.admin.id },
    ]);
    const theirs = await k.staffSignIn("night.shift@example.test");
    expect((await page(theirs)).notices[0]).toMatchObject({ kind: "ROLE_YOURS", target_key: "SUPPORT", read: false });
    expect(await kinds(theirs)).not.toContain("STAFF_GRANTED");
    expect(await kinds(support)).not.toContain("STAFF_GRANTED");
    expect((await page(admin)).notices[0]).toMatchObject({ kind: "STAFF_GRANTED", target_id: hire, target_key: "SUPPORT", read: true });

    expect((await staff(`/${hire}/role`, { role: "OPS", reason: REASON }, "PUT")).status).toBe(200);
    expect((await page(theirs)).notices.slice(0, 3)).toMatchObject([{ kind: "ROLE_YOURS", target_key: "OPS" }, { kind: "ROLE_YOURS", target_key: "SUPPORT" }, { kind: "SWITCH_OFF" }]); // an OPS bell now
    expect((await mark(theirs, { all: true, until: k.clock.now().toISOString() })).status).toBe(200);
    k.clock.advance(1000);
    expect((await staff(`/${hire}/revoke`, { reason: REASON })).status).toBe(200);
    expect((await stored("target_id = $1 OR user_id = $1", [hire])).map((r) => r["kind"])).toEqual(["ROLE_YOURS", "STAFF_GRANTED", "ROLE_YOURS", "STAFF_ROLE_CHANGED", "STAFF_REVOKED"]);
    expect((await k.call(theirs, "GET", NOTICES)).status).toBe(404);
  });

  it("a problem: every role hears once, when it opens; an event that is announced twice leaves one notice", async () => {
    const sys = k.db.poolAs("app_system");
    k.clock.advance(1000); // after the changes of staff, so it is the newest for everyone
    const now = k.clock.now();
    await inSystemTx(sys, (tx) => openException(tx, { orderId: null, storeId: STORE, type: "POS_UNKNOWN", severity: "P0", slaMinutes: 10, details: {}, now }));
    const x = (await k.db.owner.query<{ id: string }>("SELECT id FROM order_exceptions WHERE type = 'POS_UNKNOWN'")).rows[0]?.id ?? "";
    expect(await stored("target_id = $1", [x])).toEqual([{ kind: "EXCEPTION_OPENED", roles: everyone, user_id: null, target_id: x, target_key: null, actor_id: null }]);
    for (const s of [admin, ops, support, finance]) {
      expect((await page(s)).notices[0]).toMatchObject({ kind: "EXCEPTION_OPENED", target_id: x, exception_type: "POS_UNKNOWN", urgent: true, order_id: null, short_code: null, store_name: expect.any(String), read: false });
    }
    const again = { kind: "EXCEPTION_OPENED", targetId: x, eventKey: `exception:${x}`, now } as const;
    await inSystemTx(sys, async (tx) => { await addStaffNotice(tx, again); await addStaffNotice(tx, again); });
    expect(await count("staff_notices WHERE target_id = $1", [x])).toBe(1);
  });

  it("a customer's report: one notice that leads to the case, none for the queue item behind it, and one for each answer", async () => {
    const h = harness(k.db);
    const c = await guestReadyToPay(h, 4100);
    await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
    const order = await orderFor(k.db.owner, c.checkoutId);
    if (!order) throw new Error("no order");
    const [caseId, messageId] = [randomUUID(), randomUUID()];
    await k.db.owner.query("INSERT INTO support_cases (id, order_id, store_id, category, priority, channel, description) VALUES ($1, $2, $3, 'ALLERGY', 'URGENT', 'WEB', 'Peanuts in the tea')", [caseId, order.id, STORE]);
    const effect = (key: string, payload: Record<string, unknown>) => ({ id: "1", topic: "support.case" as const, aggregateId: order.id, effectKey: key, payload, attempts: 0 });
    for (let run = 0; run < 2; run++) await openCaseItem(h.sys, effect(`support.case:${caseId}`, { case_id: caseId })); // the worker may run an effect twice
    expect(await count("order_exceptions WHERE order_id = $1 AND type = 'ALLERGY_REPORT'", [order.id])).toBe(1);
    expect(await stored("created_at >= $1", [h.clock.now()])).toEqual([{ kind: "CASE_OPENED", roles: ["SUPPORT", "OPS", "ADMIN"], user_id: null, target_id: caseId, target_key: null, actor_id: null }]);
    for (let run = 0; run < 2; run++) await openCaseItem(h.sys, effect(`support.reply:${messageId}`, { case_id: caseId, message_id: messageId }));
    expect((await stored("created_at >= $1", [h.clock.now()])).map((r) => r["kind"]).sort()).toEqual(["CASE_OPENED", "CASE_REPLIED"]);
    const top = (await page(support)).notices.filter((n) => n.target_id === caseId);
    expect(top).toHaveLength(2);
    for (const n of top) expect(n).toMatchObject({ case_category: "ALLERGY", urgent: true, order_id: order.id, short_code: expect.any(String), store_name: expect.any(String), read: false });
    expect(JSON.stringify(top)).not.toContain("Peanuts"); // the customer's words stay on the case page
    expect((await page(finance)).notices.filter((n) => n.target_id === caseId)).toEqual([]);
  });
});
