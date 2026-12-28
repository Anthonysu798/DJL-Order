// Onboarding + team over HTTP: OTP sign-up → cookie session → steps 2–9 with CSRF + Idempotency-Key → READY_FOR_REVIEW.
// specs/08 §3, §7 Team, §10; SEC-013/SEC-014.
import { MemoryNotifier, MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig, merchantTeamRoutes, onboardingRoutes } from "@maple/app-api/testkit";
import { dispatchOnce, sendCustomerNotification, sendMerchantNotification, systemClock, type NotifyDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

const ORIGIN = "http://localhost:3000";
const BOBA_STORE = "00000000-0000-7000-8000-000000000101";
let db: TestDb;
let app: ReturnType<typeof buildApp>;
const outbox: { to: string; code: string }[] = [];

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper: new Uint8Array(32).fill(9), geocoder: mockGeocoder(),
    sender: { sendSignInCode: async (m) => { outbox.push(m); } },
    payments: new MockPaymentsAdapter(), piiKey: new Uint8Array(32).fill(9), webOrigin: ORIGIN, env: "ci",
  });
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services });
  // Until app.ts registers these modules, mount them here (after merchantStoreRoutes' /v1/merchant/* middleware).
  if (!app.routes.some((r) => r.path === "/v1/merchant/onboarding")) onboardingRoutes(app, services);
  if (!app.routes.some((r) => r.path === "/v1/merchant/stores/:id/members")) merchantTeamRoutes(app, services);
});
afterAll(async () => { await db.dispose(); });

const post = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify(body) });

function cookiesFrom(res: Response): Record<string, string> {
  return Object.fromEntries(res.headers.getSetCookie().map((c) => {
    const pair = c.split(";")[0] ?? "";
    const at = pair.indexOf("=");
    return [pair.slice(0, at), pair.slice(at + 1)];
  }));
}

interface Session { cookie: string; csrf: string }
interface Status { merchant_id: string | null; store_id: string | null; store_status: string | null; store_version: number | null; next_step: string | null; completion_percent: number; blockers: string[] }

async function signUp(email: string): Promise<Session> {
  const start = await app.request("/v1/auth/otp/start", post({ email, purpose: "SIGN_UP" }));
  expect(start.status).toBe(200);
  const { challenge_id } = (await start.json()) as { challenge_id: string };
  const code = outbox.at(-1)?.code ?? "";
  const noProfile = await app.request("/v1/auth/otp/verify", post({ challenge_id, code }));
  expect(noProfile.status).toBe(400);
  const verify = await app.request("/v1/auth/otp/verify", post({ challenge_id, code, sign_up: { email, first_name: "Ana", last_name: "Silva", locale: "en-CA" } }));
  expect(verify.status).toBe(204);
  const c = cookiesFrom(verify);
  return { cookie: `__Host-maple_session=${c["__Host-maple_session"]}; __Host-maple_csrf=${c["__Host-maple_csrf"]}`, csrf: c["__Host-maple_csrf"] ?? "" };
}

let n = 0;
function call(s: Session, method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
  return app.request(path, {
    method,
    headers: { "Content-Type": "application/json", Origin: ORIGIN, cookie: s.cookie, "X-CSRF-Token": s.csrf, "Idempotency-Key": `http-onboarding-${++n}`, ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function step(s: Session, name: string, body: unknown, extra: Record<string, string> = {}): Promise<Status> {
  const res = await call(s, "POST", `/v1/merchant/onboarding/${name}`, body, extra);
  expect(res.status, `${name}: ${await res.clone().text()}`).toBe(200);
  return (await res.json()) as Status;
}

describe("onboarding over HTTP", () => {
  let owner: Session;
  let status: Status;

  it("the new routes appear in the OpenAPI document", async () => {
    const doc = (await (await app.request("/v1/openapi.json")).json()) as { paths: Record<string, unknown> };
    expect(Object.keys(doc.paths)).toEqual(expect.arrayContaining([
      "/v1/merchant/onboarding", "/v1/merchant/onboarding/business", "/v1/merchant/onboarding/submit",
      "/v1/merchant/stores/{id}/members", "/v1/merchant/stores/{id}/members/{user_id}", "/v1/merchant/stores/{id}/invites/{invite_id}",
    ]));
  });

  it("sign-up opens a session for a user with no business; GET shows step 2 next", async () => {
    owner = await signUp("ana@cafe-silva.test");
    const res = await app.request("/v1/merchant/onboarding", { headers: { cookie: owner.cookie } });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ merchant_id: null, next_step: "business" });
  });

  it("step 2 needs an Idempotency-Key and CSRF; a replay answers with the first result", async () => {
    const body = {
      legal_name: "Cafe Silva Inc.", operating_name: "Cafe Silva", business_type: "CORPORATION", business_number: null,
      gst_hst_number: "123456789RT0001", qst_number: null, contact_email: "ana@cafe-silva.test", contact_phone_e164: "+14165550177",
    };
    expect((await call(owner, "POST", "/v1/merchant/onboarding/business", body, { "Idempotency-Key": "" })).status).toBe(400);
    expect((await call(owner, "POST", "/v1/merchant/onboarding/business", body, { "X-CSRF-Token": "" })).status).toBe(403);
    expect((await call(owner, "POST", "/v1/merchant/onboarding/business", { ...body, gst_hst_number: "123" })).status).toBe(400);
    const first = await call(owner, "POST", "/v1/merchant/onboarding/business", body, { "Idempotency-Key": "biz-create-0001" });
    const again = await call(owner, "POST", "/v1/merchant/onboarding/business", body, { "Idempotency-Key": "biz-create-0001" });
    expect(again.headers.get("idempotent-replayed")).toBe("true");
    status = (await first.json()) as Status;
    expect(((await again.json()) as Status).merchant_id).toBe(status.merchant_id);
  });

  it("steps 3, 4, menu, 7, 8, 9 → READY_FOR_REVIEW", async () => {
    status = await step(owner, "store", {
      merchant_id: status.merchant_id, name: "Cafe Silva", address_line1: "120 Spadina Ave", city: "Toronto", province: "ON",
      postal_code: "M5V 2L4", phone_e164: "+14165550178", cuisine_tags: ["cafe"], description: null,
    });
    const storeId = status.store_id ?? "";
    const weekly = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opens_at: "08:00", closes_at: "18:00", service: "ALL" }));
    status = await step(owner, "hours", { store_id: storeId, expected_version: status.store_version, weekly, overrides: [] });
    expect(status.next_step).toBe("menu");

    const draft = (await (await app.request(`/v1/merchant/stores/${storeId}/menu/draft`, { headers: { cookie: owner.cookie } })).json()) as { content_hash: string };
    const patched = await call(owner, "PATCH", `/v1/merchant/stores/${storeId}/menu/draft`, { expected_hash: draft.content_hash, operations: [
      { op: "upsert_category", category: { temp_key: "tmp:drinks", name: "Drinks", available_windows: null } },
      { op: "upsert_item", item: { temp_key: "tmp:latte", category_key: "tmp:drinks", name: "Latte", description: null, price_cents: 525,
        tax_category: "BEVERAGE", image_url: null, dietary_tags: [], allergens: ["MILK"], spice_level: null, max_qty_per_order: 10, group_keys: [] } },
    ] });
    expect(patched.status).toBe(200);
    const { draft_version_id } = (await patched.json()) as { draft_version_id: string };
    expect((await call(owner, "POST", `/v1/merchant/stores/${storeId}/menu/publish`, { draft_version_id })).status).toBe(200);

    const current = (await (await app.request(`/v1/merchant/onboarding?store_id=${storeId}`, { headers: { cookie: owner.cookie } })).json()) as Status;
    status = await step(owner, "fulfillment", {
      store_id: storeId, expected_version: current.store_version, accepts_pickup: true, pickup_instructions: "Pickup shelf by the till.",
      delivery: { mode: "MAPLE_COURIERS", radius_m: 4000, own_driver_fee_cents: null, own_driver_eta_minutes: null },
    });
    expect(status).toMatchObject({ next_step: "agreement" });
    status = await step(owner, "agreement", { store_id: storeId, agreement_version: "2026-12-01", accepted: true, signed_name: "Ana Silva", fee_payer: "CUSTOMER" });
    status = await step(owner, "submit", { store_id: storeId, expected_version: status.store_version });
    expect(status).toMatchObject({ store_status: "READY_FOR_REVIEW", next_step: null });
    expect(status.blockers).not.toContain("MENU");
  });

  it("08 §3 step 9: submitting emails the owner that the store is in review, exactly once", async () => {
    const sender = new MemoryNotifier();
    const notify: NotifyDeps = {
      pool: db.poolAs("app_system"), clock: systemClock, logger: memoryLogger(), piiKey: new Uint8Array(32).fill(9), tokenPepper: new Uint8Array(32).fill(9),
      sender, webOrigin: "https://www.maple.test", render: (who, template, locale, channel, vars) => ({ subject: `${who} ${template} ${channel}`, body: `[${locale}] ${vars["store"]}` }),
    };
    const run = () => dispatchOnce({ pool: notify.pool, now: new Date(Date.now() + 1000), logger: memoryLogger(), handlers: {
      "notify.send": (row) => sendCustomerNotification(notify, row), "merchant.notify": (row) => sendMerchantNotification(notify, row),
    } });
    await run();
    await run();
    const rows = (await db.owner.query("SELECT topic, status, last_error FROM outbox WHERE aggregate_id = $1", [status.store_id])).rows;
    expect(rows).toEqual([{ topic: "merchant.notify", status: "DONE", last_error: null }]);
    expect(sender.sent.map((m) => ({ to: m.to, subject: m.subject, body: m.body }))).toEqual([
      { to: "ana@cafe-silva.test", subject: "MERCHANT merchant.store_in_review EMAIL", body: "[en-CA] Cafe Silva" },
    ]);
  });

  it("09 §17: submitting told the reviewers' bell once, about this store; the owner's connection can't read the bell", async () => {
    const { rows } = await db.owner.query("SELECT kind, roles, user_id, target_id, target_key, actor_id FROM staff_notices");
    expect(rows).toEqual([{ kind: "STORE_SUBMITTED", roles: ["OPS", "ADMIN"], user_id: null, target_id: status.store_id, target_key: null, actor_id: null }]);
    await expect(db.poolAs("app_rw").query("SELECT 1 FROM staff_notices")).rejects.toThrow(/permission denied/);
  });

  it("team: the new owner lists and invites on their store; another merchant's store is 404", async () => {
    const storeId = status.store_id ?? "";
    const team = await app.request(`/v1/merchant/stores/${storeId}/members`, { headers: { cookie: owner.cookie } });
    expect(team.status).toBe(200);
    expect(((await team.json()) as { members: { role: string; email_masked: string }[] }).members).toEqual([
      expect.objectContaining({ role: "OWNER", email_masked: "a•••@cafe-silva.test" }),
    ]);
    const invite = await call(owner, "POST", `/v1/merchant/stores/${storeId}/members`, { email: "barista@cafe-silva.test", role: "STAFF", store_ids: null });
    expect(invite.status).toBe(201);
    expect(JSON.stringify(await invite.json())).not.toContain("barista@");
    expect((await app.request(`/v1/merchant/stores/${BOBA_STORE}/members`, { headers: { cookie: owner.cookie } })).status).toBe(404);
  });
});
