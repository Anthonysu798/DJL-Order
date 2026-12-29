// Square over HTTP (02 §10.3, §10.7; EC-103): the webhook takes only signed, fresh, exact bytes; the Settings routes need a
// signed-in owner, CSRF and a recent sign-in; without Square's settings the page says so.
import { MockPaymentsAdapter, MockPosAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { fixedClock } from "@maple/domain";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { PII, stateOf, till, type Till } from "./posLink.fixture.ts";

const ORIGIN = "http://localhost:3000";
const BOBA = "00000000-0000-7000-8000-000000000101";
let db: TestDb;
let t: Till;
let app: ReturnType<typeof buildApp>;
let bare: ReturnType<typeof buildApp>;
const clock = fixedClock("2027-01-15T17:00:00Z");
const log = memoryLogger("api");
const codes: string[] = [];

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  t = till(db.poolAs("app_system"), clock);
  const base = {
    pool: db.poolAs("app_rw"), clock, pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(), sender: { sendSignInCode: async (m: { code: string }) => { codes.push(m.code); } },
    payments: new MockPaymentsAdapter(), piiKey: PII, webOrigin: ORIGIN, env: "ci",
  };
  const make = (services: ReturnType<typeof buildServices>) => buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: log, ready: async () => true, services });
  app = make(buildServices({ ...base, pos: { till: t.work, square: t.link, deliverect: null, livemode: false } }));
  bare = make(buildServices(base));
});
afterAll(async () => { await db.dispose(); });

async function signIn(email: string) {
  const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify(body) });
  const { challenge_id } = (await (await app.request("/v1/auth/otp/start", json({ email, purpose: "SIGN_IN" }))).json()) as { challenge_id: string };
  const res = await app.request("/v1/auth/otp/verify", json({ challenge_id, code: codes.at(-1) }));
  const cookies = Object.fromEntries(res.headers.getSetCookie().map((c) => { const [pair = ""] = c.split(";"); const at = pair.indexOf("="); return [pair.slice(0, at), pair.slice(at + 1)]; }));
  const csrf = cookies["__Host-maple_csrf"] ?? "";
  return { cookie: `__Host-maple_session=${cookies["__Host-maple_session"]}; __Host-maple_csrf=${csrf}`, csrf };
}

describe("POST /v1/webhooks/square", () => {
  const send = (body: string, headers: Headers) => app.request("/v1/webhooks/square", { method: "POST", body, headers });
  const event = (id: string, at = clock.now()) => JSON.stringify({ merchant_id: "SYNTH_MERCHANT", type: "catalog.version.updated", event_id: id, created_at: at.toISOString(), data: { type: "catalog_version", id: "v-1", object: { secret_text: "never kept" } } });
  const signed = (body: string) => MockPosAdapter.signedHeaders(new TextEncoder().encode(body));
  const rows = async (id: string) => (await db.owner.query("SELECT account_ref, payload, processed_at FROM inbound_webhooks WHERE provider = 'square' AND provider_event_id = $1", [id])).rows;

  it("keeps ids only, once, and answers a resend the same", async () => {
    const body = event("sq-1");
    for (let i = 0; i < 2; i++) expect((await send(body, signed(body))).status).toBe(200);
    expect(await rows("sq-1")).toEqual([{ account_ref: "SYNTH_MERCHANT", payload: { type: "catalog.version.updated", account: "SYNTH_MERCHANT", object_id: "v-1", livemode: false }, processed_at: null }]);
  });

  it("EC-103: no signature, another one, changed bytes, or older than 5 minutes: refused and not kept", async () => {
    const body = event("sq-bad");
    const old = event("sq-old", new Date(clock.now().getTime() - 5 * 60_000 - 1_000));
    expect((await send(body, new Headers())).status).toBe(400);
    expect((await send(body, signed(`${body} `))).status).toBe(400);
    expect((await send(`${body} `, signed(body))).status).toBe(400);
    expect((await send(old, signed(old))).status).toBe(400);
    expect([...await rows("sq-bad"), ...await rows("sq-old")]).toEqual([]);
    expect((await bare.request("/v1/webhooks/square", { method: "POST", body, headers: signed(body) })).status).toBe(404);
  });
});

describe("Settings → Square", () => {
  const path = `/v1/merchant/stores/${BOBA}/pos`;
  it("the owner connects end to end; no answer and no log holds a token", async () => {
    const me = await signIn("owner@chatime.test");
    const answers: string[] = [];
    const call = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
      const res = await app.request(url, { method, headers: { cookie: me.cookie, Origin: ORIGIN, "X-CSRF-Token": me.csrf, "Content-Type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const text = await res.text();
      answers.push(text);
      return { status: res.status, body: JSON.parse(text) as Record<string, unknown> & { link?: { status: string } | null } };
    };
    expect((await call("GET", path)).body).toEqual({ can_connect: ["SQUARE"], code_until: null, link: null });
    expect((await call("POST", `${path}/square/connect`, undefined, { "X-CSRF-Token": "x" })).status).toBe(403);
    const started = await call("POST", `${path}/square/connect`);
    expect(started.status).toBe(200);
    const state = stateOf(String(started.body["authorize_url"]));
    expect((await call("POST", "/v1/merchant/pos/square/finish", { code: "c", state: "short" })).status).toBe(400);
    expect(await call("POST", "/v1/merchant/pos/square/finish", { code: t.oauth.approve(state), state })).toEqual({ status: 200, body: { store_id: BOBA } });
    expect((await call("GET", `${path}/square/locations`)).status).toBe(200);
    expect((await call("POST", `${path}/square/location`, { location_id: "SYNTH_LOC_MAIN" })).body.link).toMatchObject({ status: "ACTIVE", menu: "READING" });
    expect((await call("GET", `${path}/taxes`)).body).toMatchObject({ untaxed: null, taxes: [{ tax_id: "SYNTH_TAX_HST_DRINK", category: null }, { tax_id: "SYNTH_TAX_HST_FOOD", category: null }] });
    expect((await call("PUT", `${path}/taxes`, { taxes: [{ tax_id: "NOT_THERE", category: "EXEMPT" }], untaxed: null })).status).toBe(409);
    expect((await call("PUT", `${path}/taxes`, { taxes: [{ tax_id: "SYNTH_TAX_HST_FOOD", category: "ALCOHOL" }], untaxed: null })).status).toBe(400);
    clock.advance(11 * 60_000);
    expect((await call("POST", `${path}/tablet-only`)).body).toMatchObject({ error: { code: "STEP_UP_REQUIRED" } });
    expect(answers.join() + JSON.stringify(log)).not.toMatch(/mock_access|mock_refresh/);
    const payouts = await call("GET", `/v1/merchant/stores/${BOBA}/payouts`);
    expect(payouts.body).toEqual({ payouts: [], next: null, first_pending: true });
  });

  it("nobody signed in: 401; without Square's settings: the tablet is the only way", async () => {
    expect((await app.request(path)).status).toBe(401);
    const me = await signIn("owner@chatime.test");
    expect(await (await bare.request(path, { headers: { cookie: me.cookie } })).json()).toEqual({ can_connect: [], code_until: null, link: null });
    expect((await bare.request(`${path}/square/connect`, { method: "POST", headers: { cookie: me.cookie, Origin: ORIGIN, "X-CSRF-Token": me.csrf } })).status).toBe(503);
    expect((await bare.request("/v1/merchant/stores/00000000-0000-7000-8000-000000002001/pos", { headers: { cookie: me.cookie } })).status).toBe(404);
  });
});
