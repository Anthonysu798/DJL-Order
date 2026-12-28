// HTTP edge for M5: order board (08 §10), tracking link (07 UX-007) and admin queue (09 §12). Checks the edge rules —
// CSRF on cookie writes, 409 ORDER_CHANGED with the current order, 404 for strangers, no-store, header-only tokens.
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { trackingToken } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const ORIGIN = "http://localhost:3000";
let db: TestDb;
let h: Harness;
let app: ReturnType<typeof buildApp>;
const codes: { to: string; code: string }[] = [];
const pepper = new Uint8Array(32).fill(7);
let n = 700;
let adminMfa = true; // flipped by the admin test: staging/prod rules first, then local/ci

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper, geocoder: { geocode: async () => null } as never, clock: h.clock,
    sender: { sendSignInCode: async (m) => { codes.push(m); } }, payments: h.mock, piiKey: h.deps.piiKey, webOrigin: ORIGIN, env: "ci",
    admin: { ...h.sys, get requireMfa() { return adminMfa; } },
  });
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services });
});
afterAll(async () => { await db.dispose(); });

const post = (body: unknown, s?: { cookie: string; csrf: string }, extra: Record<string, string> = {}) => ({
  method: "POST", body: JSON.stringify(body),
  headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": crypto.randomUUID(), ...(s ? { cookie: s.cookie, "X-CSRF-Token": s.csrf } : {}), ...extra },
});

async function signIn(email: string): Promise<{ cookie: string; csrf: string }> {
  const start = await app.request("/v1/auth/otp/start", post({ email, purpose: "SIGN_IN" }));
  const { challenge_id } = (await start.json()) as { challenge_id: string };
  const verify = await app.request("/v1/auth/otp/verify", post({ challenge_id, code: codes.at(-1)?.code ?? "" }));
  expect(verify.status).toBe(204);
  const c = Object.fromEntries(verify.headers.getSetCookie().map((x) => { const p = x.split(";")[0] ?? ""; const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
  return { cookie: `__Host-maple_session=${c["__Host-maple_session"]}; __Host-maple_csrf=${c["__Host-maple_csrf"]}`, csrf: c["__Host-maple_csrf"] ?? "" };
}

async function placed(): Promise<{ id: string; cartId: string; version: number }> {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  const r = (await db.owner.query("SELECT cart_id, version FROM orders WHERE id = $1", [o.id])).rows[0];
  return { id: o.id, cartId: r.cart_id, version: r.version };
}

describe("order board over HTTP (08 §10)", () => {
  it("lists, refuses a write without CSRF, accepts with it, answers a stale version with 409 + the current order; strangers get 404", async () => {
    const owner = await signIn("owner@chatime.test");
    const o = await placed();
    const board = await app.request(`/v1/merchant/orders?store_id=${seedIds.bobaLab}&view=live`, { headers: { cookie: owner.cookie } });
    expect(board.status).toBe(200);
    expect(((await board.json()) as { orders: { order_id: string }[] }).orders.map((x) => x.order_id)).toContain(o.id);

    const noCsrf = await app.request(`/v1/merchant/orders/${o.id}/accept`, post({ expected_version: o.version, prep_minutes: 15 }, { cookie: owner.cookie, csrf: "" }));
    expect(noCsrf.status).toBe(403);
    const ok = await app.request(`/v1/merchant/orders/${o.id}/accept`, post({ expected_version: o.version, prep_minutes: 15 }, owner));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ order_id: o.id, status: "ACCEPTED" });
    const stale = await app.request(`/v1/merchant/orders/${o.id}/ready`, post({ expected_version: o.version }, owner));
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ error: { code: "ORDER_CHANGED", details: { order: { order_id: o.id, status: "ACCEPTED" } } } });

    // A member of another merchant (Pho Linh) — signed in, merchant session, but not Boba Lab's.
    await db.owner.query(
      `INSERT INTO users (id, auth_subject, email, display_name) VALUES ('00000000-0000-7000-8000-0000000f0001', 'seed|stranger', 'stranger@pholinh.test', 'Stranger') ON CONFLICT DO NOTHING`);
    await db.owner.query(
      `INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ('00000000-0000-7000-8000-000000002000', '00000000-0000-7000-8000-0000000f0001', 'OWNER') ON CONFLICT DO NOTHING`);
    const stranger = await signIn("stranger@pholinh.test");
    const peek = await app.request(`/v1/merchant/orders/${o.id}/ready`, post({ expected_version: o.version + 1 }, stranger));
    expect(peek.status).toBe(404);
  });
});

describe("order tracking link (07 UX-007)", () => {
  it("needs the token in a header, never answers for another order, and cancels before acceptance", async () => {
    const a = await placed();
    const b = await placed();
    const tokenA = trackingToken(pepper, a.id, a.cartId);
    expect((await app.request(`/v1/orders/${a.id}/track`)).status).toBe(404);
    expect((await app.request(`/v1/orders/${b.id}/track`, { headers: { "X-Tracking-Token": tokenA } })).status).toBe(404);
    const res = await app.request(`/v1/orders/${a.id}/track`, { headers: { "X-Tracking-Token": tokenA } });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ order_id: a.id, can_cancel: true, charged: expect.any(String) });

    const noOrigin = await app.request(`/v1/orders/${a.id}/track/cancel`, { method: "POST", headers: { "Content-Type": "application/json", "X-Tracking-Token": tokenA }, body: JSON.stringify({ reason: "CHANGED_MIND" }) });
    expect(noOrigin.status).toBe(403);
    const cancel = await app.request(`/v1/orders/${a.id}/track/cancel`, post({ reason: "CHANGED_MIND" }, undefined, { "X-Tracking-Token": tokenA }));
    expect(cancel.status).toBe(200);
    expect(await cancel.json()).toMatchObject({ result: "CANCELED_NOT_CHARGED" });
  });
});

describe("admin API (09 §12)", () => {
  it("looks absent to non-admins and serves the queue and timeline to ops", async () => {
    const alice = await signIn("alice@test.maple");
    expect((await app.request("/v1/admin/exceptions", { headers: { cookie: alice.cookie } })).status).toBe(404);
    expect((await app.request("/v1/admin/exceptions")).status).toBe(404);
    const ops = await signIn("ops@test.maple");
    // Security review H2: with MFA required, an email-OTP session of a real OPS user still sees 404 (no ADMIN session).
    expect((await app.request("/v1/admin/exceptions", { headers: { cookie: ops.cookie } })).status).toBe(404);
    adminMfa = false; // local/ci rules
    const q = await app.request("/v1/admin/exceptions?status=ALL", { headers: { cookie: ops.cookie } });
    expect(q.status).toBe(200);
    expect(await q.json()).toMatchObject({ exceptions: expect.any(Array) });
    const o = await placed();
    const t = await app.request(`/v1/admin/orders/${o.id}/timeline`, { headers: { cookie: ops.cookie } });
    expect(t.status).toBe(200);
    expect(await t.json()).toMatchObject({ order_id: o.id, fulfillment_status: "PLACED", payment_status: "AUTHORIZED" });
    const bad = await app.request("/v1/admin/exceptions/00000000-0000-7000-8000-0000000fffff/actions", post({ action: "resolve", expected_version: 0, code: "OTHER", note: "short" }, ops));
    expect(bad.status).toBe(400);
  });
});
