// The staff console over HTTP as it runs in production (09 §1): the second step is required, admin services use the
// app_system login, and staff sign in by email and then with an authenticator code. Shared by the staff-role tests and
// the red-team tests RT-032 and RT-034.
import { MemoryNotifier, MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { dispatchOnce, sendAdminAlert, totpAt, type AdminDeps, type NotifyDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import { memoryLogger } from "@maple/observability";
import { expect } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

export const ORIGIN = "http://localhost:3000";
export const REASON = "Checked with them on a video call";
const KEY = new Uint8Array(32).fill(9);
export interface Session { cookie: string; csrf: string }
type App = ReturnType<typeof buildApp>;
type Headers = Record<string, string>;

export const errorOf = async (res: Response) => ((await res.clone().json()) as { error?: { code: string; retryable: boolean; details?: Record<string, unknown> } }).error;
export const codeOf = async (res: Response) => (await errorOf(res))?.code;
export const reasonOf = async (res: Response) => (await errorOf(res))?.details?.["reason"];
const read = (res: Response): Session => {
  const c = Object.fromEntries(res.headers.getSetCookie().map((v) => { const p = v.split(";")[0] ?? ""; const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
  return { cookie: `__Host-maple_session=${c["__Host-maple_session"]}; __Host-maple_csrf=${c["__Host-maple_csrf"]}`, csrf: c["__Host-maple_csrf"] ?? "" };
};

export interface Console {
  readonly db: TestDb;
  readonly clock: ReturnType<typeof fixedClock>;
  readonly app: App;
  /** app_system, as the admin services use it. */
  readonly admin: AdminDeps;
  /** Another API on the same database, with its own environment and, if wanted, routes of the test's own. */
  appWith(env: Record<string, string>, mount?: (app: App) => void): App;
  call(s: Session | null, method: string, path: string, body?: unknown, headers?: Headers, app?: App): Promise<Response>;
  /** A session from the email code alone: enough for /v1/admin/me, not for the console. */
  emailSignIn(email: string): Promise<Session>;
  /** Email code, then an authenticator code (set up on the first call): an ADMIN session, proven a moment ago. */
  staffSignIn(email: string): Promise<Session>;
  secretOf(email: string): string | undefined;
  userId(email: string): Promise<string>;
  count(sql: string, params?: unknown[]): Promise<number>;
  /** Sends what waits in the outbox and returns every alert email so far. */
  alerts(): Promise<MemoryNotifier["sent"]>;
  dispose(): Promise<void>;
}

export async function openConsole(): Promise<Console> {
  const db = await createTestDb();
  await seedProfile(db.owner, "dev");
  await db.owner.query("UPDATE platform_roles SET mfa_enrolled_at = NULL");
  const clock = fixedClock("2026-12-21T15:00:00Z");
  const codes: string[] = [];
  const secrets = new Map<string, string>();
  const payments = new MockPaymentsAdapter();
  const admin: AdminDeps = { pool: db.poolAs("app_system"), clock, payments, logger: memoryLogger("api"), requireMfa: true };
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper: KEY, geocoder: mockGeocoder(), clock, payments, piiKey: KEY, webOrigin: ORIGIN, env: "ci", admin,
    sender: { sendSignInCode: async (m) => { codes.push(m.code); } },
  });
  const appWith: Console["appWith"] = (env, mount) => {
    const built = buildApp({ config: loadConfig({ MAPLE_ENV: "local", ...env }), logger: memoryLogger("api"), ready: async () => true, services });
    mount?.(built);
    return built;
  };
  const app = appWith({});
  const mail = new MemoryNotifier();
  const notify: NotifyDeps = { pool: admin.pool, clock, logger: memoryLogger(), piiKey: KEY, tokenPepper: KEY, sender: mail, webOrigin: ORIGIN,
    render: (_who, template, _locale, _channel, vars) => ({ subject: template, body: JSON.stringify(vars) }) };
  let n = 0;
  const call: Console["call"] = async (s, method, path, body, headers = {}, on = app) => on.request(path, {
    method, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": `console-${++n}`, ...(s ? { cookie: s.cookie, "X-CSRF-Token": s.csrf } : {}), ...headers },
  });
  const emailSignIn: Console["emailSignIn"] = async (email) => {
    await db.owner.query("DELETE FROM auth_challenges"); // five codes an hour per address; these tests ask for more
    const start = await call(null, "POST", "/v1/auth/otp/start", { email, purpose: "SIGN_IN" });
    expect(start.status, email).toBeLessThan(300);
    const { challenge_id } = (await start.json()) as { challenge_id: string };
    const res = await call(null, "POST", "/v1/auth/otp/verify", { challenge_id, code: codes.at(-1) });
    expect(res.status, email).toBe(204);
    return read(res);
  };
  const staffSignIn: Console["staffSignIn"] = async (email) => {
    const s = await emailSignIn(email);
    if (!secrets.has(email)) {
      const setUp = await call(s, "POST", "/v1/admin/mfa/totp");
      expect(setUp.status, await setUp.clone().text()).toBe(200);
      secrets.set(email, ((await setUp.json()) as { secret: string }).secret);
    }
    clock.advance(30_000); // a code works once
    const res = await call(s, "POST", "/v1/admin/mfa/verify", { code: totpAt(secrets.get(email) ?? "", BigInt(Math.floor(clock.now().getTime() / 30_000))) });
    expect(res.status, await res.clone().text()).toBe(204);
    return read(res);
  };
  return {
    db, clock, app, admin, appWith, call, emailSignIn, staffSignIn,
    secretOf: (email) => secrets.get(email),
    userId: async (email) => (await db.owner.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email])).rows[0]?.id ?? "",
    count: async (sql, params = []) => (await db.owner.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${sql}`, params)).rows[0]?.n ?? 0,
    alerts: async () => {
      await dispatchOnce({ pool: admin.pool, now: new Date(Date.now() + 60_000), logger: memoryLogger(), handlers: { "admin.alert": (row) => sendAdminAlert(notify, row) } });
      return mail.sent;
    },
    dispose: () => db.dispose(),
  };
}
