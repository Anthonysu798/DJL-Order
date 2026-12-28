// 09 §2–3 over HTTP: admin sign-in with TOTP (ADM-001), the LIVE checklist (ADM-004), two-person approval, sending a
// store back, and kill switches (ADM-005…009). The API runs as in production: requireMfa on, app_system pool for admin.
import { MemoryNotifier, MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { dispatchOnce, sendAdminAlert, sendMerchantNotification, totpAt, type NotifyDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

const ORIGIN = "http://localhost:3000";
const STORE = "00000000-0000-7000-8000-000000000101";
const KEY = new Uint8Array(32).fill(9);
const clock = fixedClock("2026-12-21T15:00:00Z");
interface Session { cookie: string; csrf: string }

let db: TestDb;
let app: ReturnType<typeof buildApp>;
let strictServices: ReturnType<typeof buildServices>;
let ops: Session;
let admin: Session;
const codes: { to: string; code: string }[] = [];
const secrets = new Map<string, string>();
let n = 0;

const read = (res: Response): Session => {
  const c = Object.fromEntries(res.headers.getSetCookie().map((v) => { const p = v.split(";")[0] ?? ""; const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
  return { cookie: `__Host-maple_session=${c["__Host-maple_session"]}; __Host-maple_csrf=${c["__Host-maple_csrf"]}`, csrf: c["__Host-maple_csrf"] ?? "" };
};
const call = (s: Session | null, method: string, path: string, body?: unknown) => app.request(path, {
  method, body: body === undefined ? undefined : JSON.stringify(body),
  headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": `admin-stores-${++n}`, ...(s ? { cookie: s.cookie, "X-CSRF-Token": s.csrf } : {}) },
});
const step = () => BigInt(Math.floor(clock.now().getTime() / 30_000));

async function emailSignIn(email: string): Promise<Session> {
  const start = await call(null, "POST", "/v1/auth/otp/start", { email, purpose: "SIGN_IN" });
  const { challenge_id } = (await start.json()) as { challenge_id: string };
  const res = await call(null, "POST", "/v1/auth/otp/verify", { challenge_id, code: codes.at(-1)?.code });
  expect(res.status).toBe(204);
  return read(res);
}
async function totp(s: Session, email: string): Promise<Session> {
  clock.advance(30_000);
  const res = await call(s, "POST", "/v1/admin/mfa/verify", { code: totpAt(secrets.get(email) ?? "", step()) });
  expect(res.status, await res.clone().text()).toBe(204);
  expect(res.headers.getSetCookie()[0]).toMatch(/SameSite=Strict/);
  return read(res);
}
async function adminSignIn(email: string): Promise<Session> {
  const s = await emailSignIn(email);
  if (!secrets.has(email)) {
    const res = await call(s, "POST", "/v1/admin/mfa/totp");
    expect(res.status).toBe(200);
    secrets.set(email, ((await res.json()) as { secret: string }).secret);
  }
  return totp(s, email);
}

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  await db.owner.query("UPDATE platform_roles SET mfa_enrolled_at = NULL");
  await db.owner.query("UPDATE merchants SET agreement_version = $1, agreement_accepted_at = now(), agreement_accepted_by = $2, version = version + 1", ["2026-12-01", "00000000-0000-7000-8000-000000000003"]);
  const payments = new MockPaymentsAdapter();
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper: KEY, geocoder: mockGeocoder(), clock, payments, piiKey: KEY, webOrigin: ORIGIN, env: "ci",
    sender: { sendSignInCode: async (m) => { codes.push(m); } },
    admin: { pool: db.poolAs("app_system"), clock, payments, logger: memoryLogger("api"), requireMfa: true },
  });
  strictServices = services;
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services });
  ops = await adminSignIn("ops@test.maple");
  admin = await adminSignIn("admin@test.maple");
});
afterAll(async () => { await db.dispose(); });
beforeEach(async () => {
  // Every test starts from a store that passes every automatic check and waits for review.
  await db.owner.query("DELETE FROM approval_requests");
  await db.owner.query("DELETE FROM capabilities WHERE scope_kind <> 'GLOBAL'");
  await db.owner.query("UPDATE capabilities SET enabled = true");
  await db.owner.query(
    `UPDATE stores SET status = 'READY_FOR_REVIEW', phone_verified_at = now(), practice_order_at = now(), submitted_at = $2, review_checks = '{}', review_note = NULL,
       reapply_after = NULL, geocode_quality = 'APPROXIMATE', pickup_instructions = 'Front counter', live_at = NULL, pause_reason = NULL, paused_until = NULL, version = version + 1 WHERE id = $1`, [STORE, clock.now()]);
});

type Detail = { status: string; version: number; blockers: string[]; awaiting_cosign: boolean; approval: { by_me: boolean } | null; checks: Record<string, boolean>; sample_items: unknown[]; review_note: string | null };
const detail = async (s = ops) => (await (await call(s, "GET", `/v1/admin/stores/${STORE}`)).json()) as Detail;
const act = async (s: Session, body: Record<string, unknown>, version?: number) =>
  call(s, "POST", `/v1/admin/stores/${STORE}/actions`, { expected_version: version ?? (await detail(s)).version, ...body });
const ok = async (s: Session, body: Record<string, unknown>) => { const r = await act(s, body); expect(r.status, await r.clone().text()).toBe(200); return (await r.json()) as Detail; };
const tickAll = async () => { for (const key of ["ADDRESS", "PRICES", "PHOTOS", "ZONES"]) await ok(ops, { action: "check", key, done: true }); };
const code = async (r: Response) => ((await r.json()) as { error?: { code: string }; code?: string }).error?.code;

const mailer = () => {
  const sender = new MemoryNotifier();
  const deps: NotifyDeps = { pool: db.poolAs("app_system"), clock, logger: memoryLogger(), piiKey: KEY, tokenPepper: KEY, sender, webOrigin: ORIGIN,
    render: (_w, t, l, c, v) => ({ subject: `${t} ${c}`, body: `[${l}] ${JSON.stringify(v)}` }) };
  const run = () => dispatchOnce({ pool: deps.pool, now: new Date(Date.now() + 60_000), logger: memoryLogger(), handlers: {
    "merchant.notify": (row) => sendMerchantNotification(deps, row), "admin.alert": (row) => sendAdminAlert(deps, row) } });
  return { sender, run };
};

describe("ADM-001 admin sign-in", () => {
  it("an email sign-in alone reaches nothing, and a person without a role sees 404 everywhere", async () => {
    const emailOnly = await emailSignIn("support@test.maple");
    expect((await call(emailOnly, "GET", "/v1/admin/stores")).status).toBe(404);
    expect(await (await call(emailOnly, "GET", "/v1/admin/me")).json()).toMatchObject({ role: "SUPPORT", enrolled: false, ready: false });
    const owner = await emailSignIn("owner@chatime.test");
    for (const [m, p] of [["GET", "/v1/admin/me"], ["POST", "/v1/admin/mfa/totp"], ["GET", "/v1/admin/capabilities"]] as const) expect((await call(owner, m, p)).status, p).toBe(404);
    expect((await call(owner, "POST", "/v1/admin/mfa/verify", { code: "123456" })).status).toBe(404);
  });

  it("the old session ends, a code works once, and a confirmed authenticator cannot be replaced", async () => {
    const email = await emailSignIn("ops@test.maple");
    expect((await call(email, "POST", "/v1/admin/mfa/totp")).status).toBe(409);
    const s = await totp(email, "ops@test.maple");
    expect((await call(email, "GET", "/v1/admin/me")).status).toBe(404);
    const again = await call(s, "POST", "/v1/admin/mfa/verify", { code: totpAt(secrets.get("ops@test.maple") ?? "", step()) });
    expect(again.status).toBe(422);
    expect(await (await call(s, "GET", "/v1/admin/me")).json()).toMatchObject({ role: "OPS", ready: true });
  });

  it("five wrong codes lock the factor, even for the right code; the next lock is longer and admins are told each time", async () => {
    ops = await totp(ops, "ops@test.maple");
    const s = await emailSignIn("ops@test.maple");
    const right = () => totpAt(secrets.get("ops@test.maple") ?? "", step());
    const wrong = () => (right() === "000000" ? "111111" : "000000");
    clock.advance(60_000);
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await call(s, "POST", "/v1/admin/mfa/verify", { code: wrong() })).status);
    expect(statuses).toEqual([422, 422, 422, 422, 429]);
    expect((await call(s, "POST", "/v1/admin/mfa/verify", { code: right() })).status).toBe(429);
    clock.advance(15 * 60_000);
    // The door's own limit (ten answers a minute, 09 §12) counts on the database's clock, which this test does not move.
    await db.owner.query("DELETE FROM rate_limit_windows");
    for (let i = 0; i < 4; i++) await call(s, "POST", "/v1/admin/mfa/verify", { code: wrong() });
    const second = await call(s, "POST", "/v1/admin/mfa/verify", { code: wrong() });
    expect(await second.json()).toMatchObject({ error: { code: "RATE_LIMITED", details: { retry_after_s: 1800 } } });
    clock.advance(16 * 60_000);
    expect((await call(s, "POST", "/v1/admin/mfa/verify", { code: right() })).status).toBe(429);
    clock.advance(15 * 60_000);
    ops = await totp(s, "ops@test.maple");
    const alerts = await db.owner.query("SELECT payload->>'scope' AS min FROM outbox WHERE payload->>'template' = 'admin.locked' ORDER BY id");
    expect(alerts.rows).toEqual([{ min: "15" }, { min: "30" }]);
    expect((await db.owner.query("SELECT locks_in_a_row FROM admin_totp WHERE locks_in_a_row > 0")).rows).toEqual([]);
  });

  it("the staff API takes writes only from the console's own origin, so no ADMIN cookie lands on the customer site", async () => {
    const config = { ...loadConfig({ MAPLE_ENV: "local" }), adminOrigin: "https://admin.maple.test" };
    const strict = buildApp({ config, logger: memoryLogger("api"), ready: async () => true, services: strictServices });
    const r = await strict.request("/v1/admin/mfa/verify", { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify({ code: "123456" }) });
    expect(r.status).toBe(404);
    expect(r.headers.getSetCookie()).toEqual([]);
  });

  it("a merchant login that is only a member of app_rw cannot tick its own review", async () => {
    const c = db.owner;
    try {
      await c.query("BEGIN");
      await c.query("CREATE ROLE maple_api_probe NOLOGIN IN ROLE app_rw");
      await c.query("SET LOCAL ROLE maple_api_probe");
      await c.query("SELECT set_config('app.merchant_ids', $1, true)", ["00000000-0000-7000-8000-000000000100"]);
      await expect(c.query("UPDATE stores SET review_checks = '{\"PRICES\": {}}', version = version + 1 WHERE merchant_id = $1", ["00000000-0000-7000-8000-000000000100"]))
        .rejects.toMatchObject({ code: "42501", message: "review facts are written by reviewers only" });
    } finally {
      await c.query("ROLLBACK");
    }
  });

  it("an admin session ends after 30 idle minutes and never outlives 8 hours", async () => {
    clock.advance(31 * 60_000);
    expect((await call(admin, "GET", "/v1/admin/me")).status).toBe(404);
    admin = await adminSignIn("admin@test.maple");
    for (let i = 0; i < 23; i++) { clock.advance(20 * 60_000); expect((await call(admin, "GET", "/v1/admin/me")).status).toBe(200); }
    clock.advance(25 * 60_000);
    expect((await call(admin, "GET", "/v1/admin/me")).status).toBe(404);
    admin = await adminSignIn("admin@test.maple");
    ops = await adminSignIn("ops@test.maple");
  });
});

describe("store review (09 §2)", () => {
  it("ADM-004: approval is refused with the reasons while the checklist is open", async () => {
    await db.owner.query("UPDATE stripe_accounts SET card_payments_status = 'pending' WHERE merchant_id = (SELECT merchant_id FROM stores WHERE id = $1)", [STORE]);
    const res = await act(admin, { action: "approve", reason: "Looks good to me" });
    expect(res.status).toBe(409);
    expect(await res.text()).toMatch(/STRIPE_CARD_PAYMENTS.*ADDRESS_GEOCODE.*REVIEWER_CHECKS/s);
    await db.owner.query("UPDATE stripe_accounts SET card_payments_status = 'active' WHERE merchant_id = (SELECT merchant_id FROM stores WHERE id = $1)", [STORE]);
  });

  it("two different people approve, then the store is live and its owner gets one email", async () => {
    await tickAll();
    const waiting = await ok(ops, { action: "approve", reason: "Menu and address checked" });
    expect(waiting).toMatchObject({ status: "READY_FOR_REVIEW", awaiting_cosign: true, approval: { by_me: true } });
    expect((await act(ops, { action: "approve", reason: "Approving once more" })).status).toBe(409);
    expect(await ok(admin, { action: "approve", reason: "Co-signed after a look" })).toMatchObject({ status: "LIVE", blockers: [] });
    const { sender, run } = mailer();
    await run(); await run();
    expect(sender.sent.filter((m) => m.subject?.startsWith("store.live"))).toHaveLength(1);
    const log = await db.owner.query("SELECT action, reason FROM audit_log WHERE target_id = $1 AND action LIKE 'store.approve%' ORDER BY id DESC LIMIT 2", [STORE]);
    expect(log.rows.map((r) => r.action)).toEqual(["store.approve", "store.approve.first"]);
  });

  it("two OPS approvals are not enough: one must be an ADMIN", async () => {
    await tickAll();
    await db.owner.query("INSERT INTO approval_requests (id, kind, target_id, requested_by, reason) VALUES (gen_random_uuid(), 'STORE_LIVE', $1, '00000000-0000-7000-8000-000000000007', 'x')", [STORE]);
    await db.owner.query("UPDATE platform_roles SET role = 'OPS' WHERE user_id = '00000000-0000-7000-8000-000000000007'");
    expect((await act(ops, { action: "approve", reason: "Second OPS approval" })).status).toBe(403);
    await db.owner.query("UPDATE platform_roles SET role = 'SUPPORT' WHERE user_id = '00000000-0000-7000-8000-000000000007'");
  });

  it("a menu published after the price check needs a new price check", async () => {
    await tickAll();
    expect((await detail()).blockers).toEqual([]);
    await db.owner.query("UPDATE stores SET review_checks = jsonb_set(review_checks, '{PRICES,menu}', '\"00000000-0000-7000-8000-00000000dead\"'), version = version + 1 WHERE id = $1", [STORE]);
    expect((await detail()).blockers).toEqual(["REVIEWER_CHECKS"]);
  });

  it("request changes and reject send it back with the note; a rejected store waits 30 days", async () => {
    await tickAll();
    await ok(ops, { action: "approve", reason: "Menu and address checked" });
    const back = await ok(ops, { action: "request_changes", note: "Add French names to the drinks." });
    expect(back).toMatchObject({ status: "DRAFT", awaiting_cosign: false, checks: { PRICES: false }, review_note: "Add French names to the drinks." });
    await db.owner.query("UPDATE stores SET status = 'READY_FOR_REVIEW', version = version + 1 WHERE id = $1", [STORE]);
    await ok(ops, { action: "reject", note: "The prices are higher than in store." });
    const wait = (await db.owner.query("SELECT reapply_after FROM stores WHERE id = $1", [STORE])).rows[0].reapply_after as Date;
    expect(wait.getTime() - clock.now().getTime()).toBe(30 * 86_400_000);
    const { sender, run } = mailer();
    await run();
    expect(sender.sent.map((m) => m.subject)).toEqual(expect.arrayContaining(["store.changes_requested EMAIL", "store.rejected EMAIL"]));
  });

  it("a stale version and a note with a link are refused", async () => {
    expect((await act(ops, { action: "check", key: "PHOTOS", done: true }, 0)).status).toBe(409);
    expect((await act(ops, { action: "reject", note: "See https://evil.test for why" })).status).toBe(400);
  });

  it("a DJL Order pause cannot be lifted or shortened by the restaurant; suspend and reinstate work", async () => {
    await tickAll();
    await db.owner.query("UPDATE stores SET status = 'LIVE', version = version + 1 WHERE id = $1", [STORE]);
    await ok(ops, { action: "pause", reason: "Food safety complaint" });
    const owner = await emailSignIn("owner@chatime.test");
    expect((await call(owner, "PUT", `/v1/merchant/stores/${STORE}/resume`)).status).toBe(409);
    expect((await call(owner, "PUT", `/v1/merchant/stores/${STORE}/pause`, { minutes: 15, until_resume: false })).status).toBe(409);
    expect(await ok(ops, { action: "resume", reason: "Inspection was passed" })).toMatchObject({ status: "LIVE" });
    expect(await ok(ops, { action: "suspend", reason: "Repeated missed orders" })).toMatchObject({ status: "SUSPENDED" });
    expect(await ok(ops, { action: "reinstate", reason: "Owner fixed the problem" })).toMatchObject({ status: "LIVE" });
  });

  it("S5, EC-243 over HTTP: the owner hands in a licence, staff check it; a manager's stop is lifted by two people", async () => {
    await db.owner.query("DELETE FROM store_permits WHERE store_id = $1", [STORE]);
    await tickAll();
    expect((await detail()).blockers).toEqual(["FOOD_PERMIT"]);
    const owner = await emailSignIn("owner@chatime.test");
    const mine = `/v1/merchant/stores/${STORE}`;
    const paper = { kind: "FOOD_PREMISES", number: "B77-1234567", issuer: "City of Toronto", expires_on: "2030-06-30" };
    const sent = await call(owner, "POST", `${mine}/permits`, paper);
    expect(sent.status, await sent.clone().text()).toBe(200);
    const id = ((await sent.json()) as { FOOD_PREMISES: { waiting: { id: string } } }).FOOD_PREMISES.waiting.id;
    expect((await call(owner, "POST", `/v1/admin/permits/${id}/actions`, { action: "verify", note: "I checked it myself" })).status).toBe(404);
    const verified = await call(ops, "POST", `/v1/admin/permits/${id}/actions`, { action: "verify", note: "Found on the city's list" });
    expect((await verified.json()) as Detail).toMatchObject({ blockers: [] });
    await db.owner.query("UPDATE stores SET status = 'LIVE', version = version + 1 WHERE id = $1", [STORE]);
    const stop = { note: "The fridge was off all night", hours_back: 1 };
    expect((await call(owner, "POST", `/v1/merchant/stores/00000000-0000-7000-8000-000000002001/stop`, stop)).status).toBe(404);
    expect(await (await call(owner, "POST", `${mine}/stop`, stop)).json()).toMatchObject({ stopped: true });
    expect((await call(owner, "PUT", `${mine}/resume`)).status).toBe(200); // answers, and changes nothing
    const stopped = (await detail()) as Detail & { stops: { id: string }[] };
    expect(stopped).toMatchObject({ status: "SUSPENDED", stops: [{ opened_by: "RESTAURANT", affected: 0 }] });
    const lift = (s: Session, body: unknown) => call(s, "POST", `/v1/admin/stops/${stopped.stops[0]?.id}/actions`, body);
    expect(await (await call(ops, "GET", `/v1/admin/stops/${stopped.stops[0]?.id}/orders`)).json()).toEqual({ orders: [], next: null });
    expect((await lift(ops, { action: "clear", note: "Food thrown away, fridge replaced" })).status).toBe(200);
    expect((await lift(ops, { action: "close", reason: "Food thrown away, fridge replaced" })).status).toBe(409);
    expect((await lift(owner, { action: "close", reason: "Food thrown away, fridge replaced" })).status).toBe(404);
    expect(await (await lift(admin, { action: "close", reason: "Saw the invoice for the fridge" })).json()).toMatchObject({ status: "LIVE", stops: [] });
  });

  it("how it joined: a reason, a fresh code, audited once, and never by somebody of the restaurant (06 §5.1)", async () => {
    const joined = async () => (await db.owner.query("SELECT joined_via, version FROM stores WHERE id = $1", [STORE])).rows[0];
    const set = { action: "set_joined", via: "PARTNER", reason: "Signed up through Deliverect" };
    clock.advance(6 * 60_000);
    expect(await code(await act(ops, set))).toBe("STEP_UP_REQUIRED");
    ops = await totp(ops, "ops@test.maple");
    expect((await act(ops, { ...set, reason: "short" })).status).toBe(400);
    expect(await ok(ops, set)).toMatchObject({ joined_via: "PARTNER" });
    const after = await joined();
    expect(await ok(ops, set)).toMatchObject({ joined_via: "PARTNER" });
    expect(await joined()).toEqual(after); // the same answer again changes nothing
    const log = await db.owner.query("SELECT before, after, reason FROM audit_log WHERE action = 'store.set_joined'");
    expect(log.rows).toEqual([{ before: { joined_via: "DIRECT" }, after: { joined_via: "PARTNER" }, reason: set.reason }]);
    await db.owner.query("INSERT INTO merchant_members (merchant_id, user_id, role, created_at) SELECT merchant_id, '00000000-0000-7000-8000-000000000006', 'STAFF', now() FROM stores WHERE id = $1", [STORE]);
    expect(await code(await act(ops, { ...set, via: "DIRECT" }))).toBe("INVALID_TRANSITION");
    await db.owner.query("DELETE FROM merchant_members WHERE user_id = '00000000-0000-7000-8000-000000000006'");
    expect(await ok(ops, { ...set, via: "DIRECT" })).toMatchObject({ joined_via: "DIRECT" });
  });

  it("SUPPORT cannot open the review queue", async () => {
    const support = await adminSignIn("support@test.maple");
    expect((await call(support, "GET", "/v1/admin/stores")).status).toBe(403);
    expect((await call(support, "GET", "/v1/admin/capabilities")).status).toBe(403);
  });
});

describe("kill switches (09 §3)", () => {
  const set = (s: Session, key: string, enabled: boolean, scope: [string, string] = ["GLOBAL", "*"]) =>
    call(s, "PUT", `/v1/admin/capabilities/${key}`, { scope_kind: scope[0], scope_value: scope[1], enabled, reason: "Testing the kill switch" });
  const enabledFor = async (key: string, storeId: string) => (await db.owner.query(
    `SELECT bool_and(c.enabled) AND bool_or(c.scope_kind = 'GLOBAL') AS on FROM capabilities c JOIN stores s ON s.id = $2 WHERE c.key = $1 AND (c.scope_kind = 'GLOBAL'
       OR (c.scope_kind = 'STORE' AND c.scope_value = s.id::text) OR (c.scope_kind = 'CITY' AND c.scope_value = lower(s.city)))`, [key, storeId])).rows[0].on;
  beforeEach(async () => { ops = await totp(ops, "ops@test.maple"); admin = await totp(admin, "admin@test.maple"); });

  it("ADM-007: OPS can only turn off; ADMIN can turn on", async () => {
    expect((await set(ops, "orders.new", false)).status).toBe(200);
    const res = await set(ops, "orders.new", true);
    expect(res.status).toBe(403);
    expect((await set(admin, "orders.new", true)).status).toBe(200);
  });

  it("ADM-006: a store switch stops that store only, and the impact preview counts live stores", async () => {
    await db.owner.query("UPDATE stores SET status = 'LIVE', version = version + 1 WHERE id = $1", [STORE]);
    expect(await (await call(ops, "GET", `/v1/admin/capabilities/impact?scope_kind=STORE&scope_value=${STORE}`)).json()).toEqual({ live_stores: 1 });
    expect((await set(ops, "orders.new", false, ["STORE", STORE])).status).toBe(200);
    expect(await enabledFor("orders.new", STORE)).toBe(false);
    expect(await enabledFor("orders.new", "00000000-0000-7000-8000-000000002001")).toBe(true);
    expect((await set(ops, "orders.new", false, ["STORE", "00000000-0000-7000-8000-00000000dead"])).status).toBe(404);
  });

  it("ADM-008: a change is audited with its reason and emails every ADMIN once; city names have one spelling", async () => {
    await set(ops, "signup.merchants", false, ["CITY", "Toronto"]);
    await set(ops, "signup.merchants", false, ["CITY", "TORONTO"]);
    expect((await db.owner.query("SELECT scope_value FROM capabilities WHERE key = 'signup.merchants' AND scope_kind = 'CITY'")).rows).toEqual([{ scope_value: "toronto" }]);
    const log = (await db.owner.query("SELECT reason, actor_id FROM audit_log WHERE action = 'capability.set' ORDER BY id DESC LIMIT 1")).rows[0];
    expect(log).toEqual({ reason: "Testing the kill switch", actor_id: "00000000-0000-7000-8000-000000000006" });
    const { sender, run } = mailer();
    await run(); await run();
    const mails = sender.sent.filter((m) => m.body.includes("signup.merchants"));
    expect(new Set(mails.map((m) => m.to))).toEqual(new Set(["admin@test.maple"]));
  });

  it("needs a code from the last 5 minutes, and refuses unknown keys and bad scopes", async () => {
    clock.advance(6 * 60_000);
    const stale = await set(ops, "orders.new", false);
    expect(await code(stale)).toBe("STEP_UP_REQUIRED");
    ops = await totp(ops, "ops@test.maple");
    expect((await set(ops, "payments.capture", false)).status).toBe(400);
    expect((await set(ops, "orders.new", false, ["PROVINCE", "Ontario"])).status).toBe(400);
    expect((await set(ops, "orders.new", false, ["GLOBAL", "toronto"])).status).toBe(400);
  });
});
