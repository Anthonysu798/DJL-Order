// Credits, invitations and the staff page through the real API app: a new friend from the link to a confirmed number, and who may
// read what (M11 §4.4).
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { memoryLogger } from "@maple/observability";
import { readMyInvite } from "@maple/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STORE } from "./credits.fixture.ts";
import { growthWorld, type GrowthWorld } from "./growth.fixture.ts";

const ORIGIN = "http://localhost:3000";
interface Session { cookie: string; csrf: string }
const codes: { to: string; code: string }[] = [];
let w: GrowthWorld;
let app: ReturnType<typeof buildApp>;
beforeAll(async () => {
  w = await growthWorld();
  const services = buildServices({
    pool: w.h.deps.pool, groupPool: w.h.sys.pool, pepper: w.h.deps.tokenPepper, geocoder: { geocode: async () => null } as never, clock: w.h.clock,
    sender: { sendSignInCode: async (m) => { codes.push(m); }, sendStorePhoneCode: async (m) => { codes.push(m); } }, payments: w.h.mock, piiKey: w.h.deps.piiKey, webOrigin: ORIGIN, env: "ci",
    admin: { ...w.h.sys, requireMfa: false }, lineOf: async () => "MOBILE",
  });
  app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services });
});
afterAll(async () => { await w.db.dispose(); });

const send = (method: string, path: string, s: Session | null, body?: unknown) => app.request(path, {
  method, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": crypto.randomUUID(), ...(s ? { cookie: s.cookie, "X-CSRF-Token": s.csrf } : {}) },
});
async function signIn(email: string, signUp = false): Promise<Session> {
  const start = await send("POST", "/v1/auth/otp/start", null, { email, purpose: signUp ? "SIGN_UP" : "SIGN_IN", locale: "en-CA" });
  const { challenge_id } = (await start.json()) as { challenge_id: string };
  const verify = await send("POST", "/v1/auth/otp/verify", null, {
    challenge_id, code: codes.at(-1)?.code ?? "", surface: "CUSTOMER", ...(signUp ? { sign_up: { email, first_name: "Sam", last_name: "Lee", locale: "en-CA" } } : {}),
  });
  expect(verify.status, await verify.clone().text()).toBe(204);
  const c = Object.fromEntries(verify.headers.getSetCookie().map((x) => { const p = x.split(";")[0] ?? ""; const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
  return { cookie: `__Host-maple_session=${c["__Host-maple_session"]}; __Host-maple_csrf=${c["__Host-maple_csrf"]}`, csrf: c["__Host-maple_csrf"] ?? "" };
}

const [asGrowthOffer, asMyInvite, asMyCredits, asAdminGrowth] = [
  (x: unknown) => x as { invitations: string }, (x: unknown) => x as { used: unknown; link: string | null; friends: unknown[] }, (x: unknown) => x as { available_cents: number }, (x: unknown) => x as { terms: Record<string, unknown> },
];

describe("credits and invitations over HTTP", () => {
  it("before sign-in only the offer is readable, and nothing says whether a code is real", async () => {
    const offer = await send("GET", "/v1/growth/offer", null);
    expect(asGrowthOffer(await offer.json()).invitations).toBe("OPEN");
    for (const path of ["/v1/me/credits", "/v1/me/invite"]) expect((await send("GET", path, null)).status).toBe(401);
    expect((await send("POST", "/v1/me/invite/join", null, { code: "ABCDEFGH" })).status).toBe(401);
  });

  it("a new friend makes an account on the invitation page, joins, and confirms their number; guessing is slowed down", async () => {
    const { id, code } = await w.inviter();
    const sam = await signIn("sam.new@example.test", true);
    expect(asMyInvite(await (await send("GET", "/v1/me/invite", sam)).json())).toMatchObject({ link: null, used: null, friends: [] });
    expect((await send("POST", "/v1/me/invite/join", { ...sam, csrf: "wrong" }, { code })).status).toBe(403);
    expect(await (await send("POST", "/v1/me/invite/join", sam, { code })).json()).toEqual({ joined: true });
    expect(await (await send("POST", "/v1/me/invite/join", sam, { code })).json()).toEqual({ joined: false });
    const sent = await send("POST", "/v1/me/invite/phone", sam, { phone_e164: "+16475558001", locale: "en-CA" });
    expect(sent.status).toBe(200);
    const { challenge_id } = (await sent.json()) as { challenge_id: string };
    const done = await send("POST", "/v1/me/invite/phone/confirm", sam, { challenge_id, phone_e164: "+16475558001", code: codes.at(-1)?.code });
    expect(asMyInvite(await done.json()).used).toEqual({ step: "JOINED", phone_confirmed: true, pays_after: null });
    expect(JSON.stringify(await readMyInvite(w.growth, id))).not.toMatch(/sam|lee|@/iu); // the inviter sees a step, not a person
    expect(await w.one("SELECT phone_e164_enc IS NULL AS unread, phone_hash IS NOT NULL AS hashed FROM users WHERE email = 'sam.new@example.test'")).toEqual({ unread: true, hashed: true });
    const tries = await Promise.all(Array.from({ length: 10 }, () => send("POST", "/v1/me/invite/join", sam, { code: "ABCDEFGH" })));
    expect(tries.some((r) => r.status === 429)).toBe(true);
  });

  it("credits: the person's own only", async () => {
    const mei = await w.person({ credit: 500 });
    const { email } = await w.one<{ email: string }>("SELECT email FROM users WHERE id = $1", [mei]);
    const mine = asMyCredits(await (await send("GET", "/v1/me/credits", await signIn(email))).json());
    expect(mine).toMatchObject({ available_cents: 500, held_cents: 0, lines: [{ kind: "GIVEN", cents: 500 }], stamps: { counted: 0, needed: 10, reward_cents: 300 } });
    const other = asMyCredits(await (await send("GET", "/v1/me/credits", await signIn("alice@test.maple"))).json());
    expect(other.available_cents).toBe(0);
  });

  it("the staff page: staff only, and a restaurant's own owner sees only its own debt", async () => {
    expect((await send("GET", "/v1/admin/growth", await signIn("alice@test.maple"))).status).toBe(404);
    const { email } = await w.one<{ email: string }>("SELECT u.email FROM users u JOIN platform_roles r ON r.user_id = u.id WHERE r.role = 'ADMIN' AND r.revoked_at IS NULL LIMIT 1");
    const staff = await signIn(email);
    const page = asAdminGrowth(await (await send("GET", "/v1/admin/growth", staff)).json());
    expect(page).toMatchObject({ earning_on: true, may_ask: true, terms: { referral_each_cents: 500 } });
    const terms = Object.fromEntries(Object.entries(page.terms).filter(([k]) => k !== "id" && k !== "since"));
    expect((await send("PUT", "/v1/admin/growth/terms", staff, { terms: { ...terms, referral_each_cents: 501 }, expected_id: page.terms["id"], reason: "more" })).status).toBe(400);
    expect((await send("PUT", "/v1/admin/growth/terms", staff, { terms: { ...terms, hold_days: 10 }, expected_id: page.terms["id"], reason: "wait a little longer" })).status).toBe(200);
    expect((await send("GET", `/v1/merchant/stores/${STORE}/credits`, await signIn("alice@test.maple"))).status).not.toBe(200);
  });
});
