// Passkeys over HTTP (SEC-014, SEC-015, 09 §1): restaurant sign-in, the staff second step, and the reset by another ADMIN.
// A software device answers the real server options, so the whole WebAuthn check runs.
import { MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { sweepPasskeyChallenges, totpAt } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, SoftPasskey, type SoftPasskeyOptions, type TestDb } from "../src/index.ts";

const ORIGIN = "http://localhost:3000";
const KEY = new Uint8Array(32).fill(9);
const clock = fixedClock("2026-12-21T15:00:00Z");
interface Session { cookie: string; csrf: string }
type Row = { id: string; label: string };

let db: TestDb;
let app: ReturnType<typeof buildApp>;
let app2: ReturnType<typeof buildApp>; // the console on its own address, as in production
const codes: string[] = [];
let n = 0;

const read = (res: Response): Session => {
  const c = Object.fromEntries(res.headers.getSetCookie().map((v) => { const p = v.split(";")[0] ?? ""; const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
  return { cookie: `__Host-maple_session=${c["__Host-maple_session"]}; __Host-maple_csrf=${c["__Host-maple_csrf"]}`, csrf: c["__Host-maple_csrf"] ?? "" };
};
const call = (s: Session | null, method: string, path: string, body?: unknown) => app.request(path, {
  method, body: body === undefined ? undefined : JSON.stringify(body),
  headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": `passkeys-${++n}`, ...(s ? { cookie: s.cookie, "X-CSRF-Token": s.csrf } : {}) },
});
const code = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;
const options = async (s: Session | null, path: string) => {
  const res = await call(s, "POST", path);
  expect(res.status, await res.clone().text()).toBe(200);
  return ((await res.json()) as { options: Record<string, unknown> }).options;
};
async function emailSignIn(email: string): Promise<Session> {
  const start = await call(null, "POST", "/v1/auth/otp/start", { email, purpose: "SIGN_IN" });
  expect(start.status, email).toBeLessThan(300);
  const { challenge_id } = (await start.json()) as { challenge_id: string };
  const res = await call(null, "POST", "/v1/auth/otp/verify", { challenge_id, code: codes.at(-1) });
  expect(res.status).toBe(204);
  clock.advance(61_000); // the next code may be asked for
  return read(res);
}
const signInWith = async (key: SoftPasskey, o: Partial<SoftPasskeyOptions> = {}, from?: Record<string, unknown>) =>
  call(null, "POST", "/v1/auth/passkey/verify", { credential: key.get(from ?? await options(null, "/v1/auth/passkey/options"), { origin: ORIGIN, ...o }) });
const add = async (s: Session, key: SoftPasskey, label = "Laptop", o: Partial<SoftPasskeyOptions> = {}) =>
  call(s, "POST", "/v1/auth/passkeys", { label, credential: key.create(await options(s, "/v1/auth/passkeys/options"), { origin: ORIGIN, ...o }) });
const staffAdd = async (s: Session, key: SoftPasskey, label = "Laptop") =>
  call(s, "POST", "/v1/admin/mfa/passkeys", { label, credential: key.create(await options(s, "/v1/admin/mfa/passkeys/options"), { origin: ORIGIN }) });
const staffCheck = async (s: Session, key: SoftPasskey) =>
  call(s, "POST", "/v1/admin/mfa/passkeys/check", { credential: key.get(await options(s, "/v1/admin/mfa/passkeys/check-options"), { origin: ORIGIN }) });

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  await db.owner.query("UPDATE platform_roles SET mfa_enrolled_at = NULL");
  const payments = new MockPaymentsAdapter();
  const build = (adminOrigin: string | null) => buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, services: buildServices({
    pool: db.poolAs("app_rw"), pepper: KEY, geocoder: mockGeocoder(), clock, payments, piiKey: KEY, webOrigin: ORIGIN, adminOrigin, env: "ci",
    sender: { sendSignInCode: async (m) => { codes.push(m.code); } },
    admin: { pool: db.poolAs("app_system"), clock, payments, logger: memoryLogger("api"), requireMfa: true },
  }) });
  app = build(null);
  app2 = build("https://admin.maple.test");
});
afterAll(async () => { await db.dispose(); });

describe("a restaurant person's passkey (SEC-014)", () => {
  const key = new SoftPasskey();
  let alice: Session;

  it("is added after a fresh sign-in, told by email, and then signs them in", async () => {
    alice = await emailSignIn("alice@test.maple");
    const res = await add(alice, key, "Counter laptop");
    expect(res.status, await res.clone().text()).toBe(200);
    expect(((await res.json()) as { passkeys: Row[] }).passkeys).toMatchObject([{ label: "Counter laptop", last_used_at: null }]);
    expect((await db.owner.query("SELECT payload FROM outbox WHERE topic = 'account.passkey_added'")).rows).toHaveLength(1);
    const signedIn = await signInWith(key);
    expect(signedIn.status).toBe(204);
    expect(signedIn.headers.getSetCookie()[0]).toMatch(/SameSite=Lax/);
    expect((await call(read(signedIn), "GET", "/v1/auth/passkeys")).status).toBe(200);
  });

  it("never says which accounts or keys exist: the options carry no list and every refusal reads the same", async () => {
    const o = await options(null, "/v1/auth/passkey/options");
    expect(o["allowCredentials"]).toBeUndefined();
    expect(o["userVerification"]).toBe("required");
    const unknown = await signInWith(new SoftPasskey());
    const wrong = await signInWith(key, { origin: "https://maple.example" });
    expect(wrong.status).toBe(unknown.status);
    expect(((await unknown.json()) as { error: { message: string } }).error.message).toBe(((await wrong.json()) as { error: { message: string } }).error.message);
  });

  it("refuses another site, no unlock, a replay, an old challenge, a copied key and a forged challenge", async () => {
    const refused = async (res: Response) => { expect(await code(res)).toBe("OTP_INVALID"); };
    await refused(await signInWith(key, { origin: "https://evil.example" }));
    await refused(await signInWith(key, { rpId: "evil.example" }));
    await refused(await signInWith(key, { verified: false }));
    const o = await options(null, "/v1/auth/passkey/options");
    expect((await signInWith(key, {}, o)).status).toBe(204);
    await refused(await signInWith(key, {}, o)); // a second answer to the same challenge
    const old = await options(null, "/v1/auth/passkey/options");
    clock.advance(5 * 60_000 + 1);
    await refused(await signInWith(key, {}, old));
    await refused(await signInWith(key, { count: 1 })); // the counter went back: two copies of one key
    await refused(await signInWith(key, {}, { challenge: Buffer.alloc(64, 1).toString("base64url") }));
  });

  it("a challenge for adding one is worthless for signing in, and for anyone else", async () => {
    const mine = await emailSignIn("alice@test.maple");
    expect(await code(await signInWith(key, {}, await options(mine, "/v1/auth/passkeys/options")))).toBe("OTP_INVALID");
    const bob = await emailSignIn("bob@test.maple");
    const stolen = new SoftPasskey().create(await options(mine, "/v1/auth/passkeys/options"), { origin: ORIGIN });
    expect(await code(await call(bob, "POST", "/v1/auth/passkeys", { label: "x", credential: stolen }))).toBe("OTP_INVALID");
  });

  it("needs a fresh sign-in to add, the same key can't be added twice, and people see only their own", async () => {
    const bob = await emailSignIn("bob@test.maple");
    expect(await code(await add(bob, key))).toBe("OTP_INVALID"); // Alice's device key, whoever asks
    expect(await (await call(bob, "GET", "/v1/auth/passkeys")).json()).toEqual({ passkeys: [] });
    const { passkeys } = (await (await call(alice, "GET", "/v1/auth/passkeys")).json()) as { passkeys: Row[] };
    expect((await call(bob, "DELETE", `/v1/auth/passkeys/${passkeys[0]?.id}`)).status).toBe(404);
    clock.advance(11 * 60_000);
    expect(await code(await call(bob, "POST", "/v1/auth/passkeys/options"))).toBe("STEP_UP_REQUIRED");
    expect(await code(await call(alice, "DELETE", `/v1/auth/passkeys/${passkeys[0]?.id}`))).toBe("STEP_UP_REQUIRED"); // a borrowed, open laptop
    expect((await call(null, "GET", "/v1/auth/passkeys")).status).toBe(401);
  });

  it("stops at ten, and a removed one stops working", async () => {
    const s = await emailSignIn("alice@test.maple");
    for (let i = 0; i < 9; i++) expect((await add(s, new SoftPasskey(), `Key ${i}`)).status).toBe(200);
    const over = await add(s, new SoftPasskey());
    expect(((await over.json()) as { error: { details: object } }).error.details).toMatchObject({ reason: "PASSKEY_LIMIT" });
    const { rows } = await db.owner.query<{ id: string }>("SELECT id FROM passkeys WHERE credential_id = $1", [key.id.toString("base64url")]);
    expect((await call(s, "DELETE", `/v1/auth/passkeys/${rows[0]?.id}`)).status).toBe(200);
    expect(await code(await signInWith(key))).toBe("OTP_INVALID");
  });

  it("used challenges are forgotten once they would be refused anyway", async () => {
    expect((await db.owner.query("SELECT 1 FROM passkey_challenges_used")).rowCount).toBeGreaterThan(0);
    clock.advance(2 * 3_600_000);
    expect(await sweepPasskeyChallenges({ pool: db.poolAs("app_system"), clock })).toBeGreaterThan(0);
    expect((await db.owner.query("SELECT 1 FROM passkey_challenges_used")).rowCount).toBe(0);
  });
});

describe("the staff second step (SEC-015)", () => {
  const opsKey = new SoftPasskey();
  const adminKey = new SoftPasskey();
  let ops: Session;
  let admin: Session;
  const userId = async (email: string) => (await db.owner.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email])).rows[0]?.id ?? "";

  it("the first passkey opens the console; an email sign-in alone doesn't, and neither does a dashboard passkey", async () => {
    const email = await emailSignIn("ops@test.maple");
    expect((await call(email, "GET", "/v1/admin/capabilities")).status).toBeGreaterThanOrEqual(400);
    const dashboard = new SoftPasskey();
    expect((await add(email, dashboard)).status).toBe(200);
    expect(await (await call(email, "GET", "/v1/admin/me")).json()).toMatchObject({ enrolled: false, totp: false, passkeys: 0, ready: false });
    const res = await staffAdd(email, opsKey);
    expect(res.status, await res.clone().text()).toBe(204);
    expect(res.headers.getSetCookie()[0]).toMatch(/SameSite=Strict/);
    ops = read(res);
    expect((await call(ops, "GET", "/v1/admin/capabilities")).status).toBe(200);
    expect((await call(email, "GET", "/v1/admin/me")).status).toBe(404); // the email session ended
    expect(await code(await staffCheck(ops, dashboard))).toBe("OTP_INVALID");
    expect(await code(await signInWith(opsKey))).toBe("OTP_INVALID");
  });

  it("someone with only the mailbox can't add a passkey or an authenticator beside the one that exists", async () => {
    const thief = await emailSignIn("ops@test.maple");
    expect(await code(await call(thief, "POST", "/v1/admin/mfa/passkeys/options"))).toBe("STEP_UP_REQUIRED");
    expect(await code(await call(thief, "POST", "/v1/admin/mfa/totp"))).toBe("STEP_UP_REQUIRED");
    expect((await call(thief, "GET", "/v1/admin/passkeys")).status).toBeGreaterThanOrEqual(400);
    const res = await staffCheck(thief, opsKey); // the real person, with the device
    expect(res.status).toBe(204);
    ops = read(res);
  });

  it("an authenticator started before a passkey existed can't be finished from an email session", async () => {
    const thief = await emailSignIn("support@test.maple");
    const { secret } = (await (await call(thief, "POST", "/v1/admin/mfa/totp")).json()) as { secret: string };
    const owner = await emailSignIn("support@test.maple");
    expect((await staffAdd(owner, new SoftPasskey())).status).toBe(204);
    const res = await call(thief, "POST", "/v1/admin/mfa/verify", { code: totpAt(secret, BigInt(Math.floor(clock.now().getTime() / 30_000))) });
    expect(await code(res)).toBe("STEP_UP_REQUIRED");
  });

  it("the last second step can't be removed", async () => {
    const { passkeys } = (await (await call(ops, "GET", "/v1/admin/passkeys")).json()) as { passkeys: Row[] };
    const only = await call(ops, "DELETE", `/v1/admin/passkeys/${passkeys[0]?.id}`);
    expect(((await only.json()) as { error: { details: object } }).error.details).toMatchObject({ reason: "LAST_FACTOR" });
    expect((await staffAdd(ops, new SoftPasskey(), "Phone")).headers.getSetCookie()).toEqual([]); // a second one keeps the session
    expect((await call(ops, "DELETE", `/v1/admin/passkeys/${passkeys[0]?.id}`)).status).toBe(200);
    expect(await code(await staffCheck(ops, opsKey))).toBe("OTP_INVALID");
  });

  it("another ADMIN resets a lost one: every step gone, every session ended, everyone told", async () => {
    admin = read(await staffAdd(await emailSignIn("admin@test.maple"), adminKey));
    const target = await userId("ops@test.maple");
    const reset = (s: Session, id: string, reason = "Called them on video") => call(s, "POST", `/v1/admin/staff/${id}/reset`, { reason });
    expect((await call(ops, "GET", "/v1/admin/staff")).status).toBe(403);
    expect((await reset(ops, target)).status).toBe(403);
    expect((await reset(admin, target, "short")).status).toBe(400);
    expect((await reset(admin, await userId("admin@test.maple"))).status).toBe(403);
    expect((await reset(admin, await userId("alice@test.maple"))).status).toBe(404);
    const res = await reset(admin, target);
    expect(res.status, await res.clone().text()).toBe(200);
    const staff = ((await res.json()) as { staff: { user_id: string; totp: boolean; passkeys: number; email_masked: string }[] }).staff;
    expect(staff.find((s) => s.user_id === target)).toMatchObject({ totp: false, passkeys: 0 });
    expect(JSON.stringify(staff)).not.toContain("ops@test.maple");
    expect((await call(ops, "GET", "/v1/admin/me")).status).toBe(404);
    expect((await db.owner.query("SELECT reason, before FROM audit_log WHERE action = 'admin.mfa_reset'")).rows).toMatchObject([{ reason: "Called them on video", before: { passkeys: 1 } }]);
    expect((await db.owner.query("SELECT 1 FROM outbox WHERE topic = 'admin.alert' AND payload->>'template' = 'admin.mfa_reset'")).rowCount).toBe(1);
    expect((await staffAdd(await emailSignIn("ops@test.maple"), new SoftPasskey())).status).toBe(204); // and they can start again
    clock.advance(6 * 60_000);
    expect(await code(await reset(admin, target))).toBe("STEP_UP_REQUIRED");
  });

  it("after a reset, a stolen device with a dashboard passkey and the old authenticator gets nowhere", async () => {
    const support = await userId("support@test.maple");
    await db.owner.query("DELETE FROM passkeys WHERE user_id = $1", [support]);
    const dashboard = new SoftPasskey();
    const s = await emailSignIn("support@test.maple");
    expect((await add(s, dashboard)).status).toBe(200);
    const { secret } = (await (await call(s, "POST", "/v1/admin/mfa/totp")).json()) as { secret: string };
    const codeNow = () => totpAt(secret, BigInt(Math.floor(clock.now().getTime() / 30_000)));
    expect((await call(s, "POST", "/v1/admin/mfa/verify", { code: codeNow() })).status).toBe(204);
    const boss = read(await staffCheck(await emailSignIn("admin@test.maple"), adminKey));
    expect((await call(boss, "POST", `/v1/admin/staff/${support}/reset`, { reason: "Phone stolen, called back" })).status).toBe(200);
    expect(await code(await signInWith(dashboard))).toBe("OTP_INVALID");
    clock.advance(30_000);
    const mailbox = await emailSignIn("support@test.maple");
    expect((await call(mailbox, "POST", "/v1/admin/mfa/verify", { code: codeNow() })).status).toBeGreaterThanOrEqual(400); // the old secret is gone
    expect((await db.owner.query("SELECT 1 FROM admin_totp WHERE user_id = $1", [support])).rowCount).toBe(0);
  });

  it("with its own address, the console's passkeys are bound to it", async () => {
    const s = await emailSignIn("ops@test.maple");
    await db.owner.query("DELETE FROM passkeys WHERE user_id = $1 AND scope = 'STAFF'", [await userId("ops@test.maple")]);
    const rp = async (path: string) => {
      const res = await app2.request(path, { method: "POST", headers: { Origin: ORIGIN, cookie: s.cookie, "X-CSRF-Token": s.csrf } });
      return ((await res.json()) as { options: { rpId?: string; rp?: { id: string } } }).options;
    };
    expect((await rp("/v1/auth/passkey/options")).rpId).toBe("localhost");
    expect((await rp("/v1/admin/mfa/passkeys/options")).rp?.id).toBe("admin.maple.test");
  });
});
