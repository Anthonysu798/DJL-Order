// The staff console over HTTP as it runs in production: the second step is required, admin services use app_system and
// the caller's address comes from one trusted header. Shared by the staff session tests (09 §1, SEC-013).
import { randomBytes, randomUUID } from "node:crypto";
import { MockPaymentsAdapter, mockGeocoder } from "@maple/adapters";
import { buildApp, buildServices, loadConfig } from "@maple/app-api/testkit";
import { totpAt } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import { memoryLogger } from "@maple/observability";
import { expect } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

export const ORIGIN = "http://localhost:3000";
/** What the edge would overwrite with the caller's address; anything else a client sends is ignored. */
export const IP_HEADER = "x-test-edge-ip";
export const STAFF = {
  admin: { id: "00000000-0000-7000-8000-000000000005", email: "admin@test.maple" },
  ops: { id: "00000000-0000-7000-8000-000000000006", email: "ops@test.maple" },
  support: { id: "00000000-0000-7000-8000-000000000007", email: "support@test.maple" },
  /** Given the FINANCE role by openConsole; the seed has nobody in it. */
  finance: { id: "00000000-0000-7000-8000-000000000001", email: "alice@test.maple" },
} as const;
export const OWNER_EMAIL = "owner@chatime.test"; // a restaurant owner without any staff role
const KEY = new Uint8Array(32).fill(9);

export interface Session { readonly cookie: string; readonly csrf: string }
export interface Device { readonly ua?: string; readonly ip?: string; readonly headers?: Record<string, string> }
export interface AuditLine { actor_kind: string; actor_id: string | null; actor_ip: string | null; action: string; target_kind: string; target_id: string | null; before: unknown; after: unknown; reason: string | null }
export type Console = Awaited<ReturnType<typeof openConsole>>;

const cookiesOf = (res: Response): Record<string, string> =>
  Object.fromEntries(res.headers.getSetCookie().map((v) => { const p = v.split(";")[0] ?? ""; const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
export const read = (res: Response): Session => {
  const c = cookiesOf(res);
  return { cookie: `__Host-maple_session=${c["__Host-maple_session"]}; __Host-maple_csrf=${c["__Host-maple_csrf"]}`, csrf: c["__Host-maple_csrf"] ?? "" };
};
const deviceHeaders = (d: Device): Record<string, string> => ({ ...(d.ua === undefined ? {} : { "User-Agent": d.ua }), ...(d.ip === undefined ? {} : { [IP_HEADER]: d.ip }), ...d.headers });

export async function openConsole(startsAt = "2026-12-21T15:00:00Z") {
  const db: TestDb = await createTestDb();
  await seedProfile(db.owner, "dev");
  await db.owner.query("UPDATE platform_roles SET mfa_enrolled_at = NULL");
  await db.owner.query("INSERT INTO platform_roles (user_id, role) VALUES ($1, 'FINANCE')", [STAFF.finance.id]);
  const clock = fixedClock(startsAt);
  const payments = new MockPaymentsAdapter();
  const codes: string[] = [];
  const secrets = new Map<string, string>();
  const services = buildServices({
    pool: db.poolAs("app_rw"), pepper: KEY, geocoder: mockGeocoder(), clock, payments, piiKey: KEY, webOrigin: ORIGIN, env: "ci",
    sender: { sendSignInCode: async (m) => { codes.push(m.code); } },
    admin: { pool: db.poolAs("app_system"), clock, payments, logger: memoryLogger("api"), requireMfa: true },
  });
  const app = buildApp({ config: { ...loadConfig({ MAPLE_ENV: "local" }), trustedIpHeader: IP_HEADER }, logger: memoryLogger("api"), ready: async () => true, services });
  let n = 0;

  const call = (s: Session | null, method: string, path: string, body?: unknown, device: Device = {}) => app.request(path, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "Content-Type": "application/json", Origin: ORIGIN, "Idempotency-Key": `console-${++n}`, ...(s ? { cookie: s.cookie, "X-CSRF-Token": s.csrf } : {}), ...deviceHeaders(device) },
  });
  const step = () => BigInt(Math.floor(clock.now().getTime() / 30_000));

  /** Step one: the emailed code. The session it opens reaches nothing in the console yet. */
  async function emailSignIn(email: string, device: Device = {}): Promise<Session> {
    const start = await call(null, "POST", "/v1/auth/otp/start", { email, purpose: "SIGN_IN" });
    expect(start.status, email).toBe(200);
    const { challenge_id } = (await start.json()) as { challenge_id: string };
    const res = await call(null, "POST", "/v1/auth/otp/verify", { challenge_id, code: codes.at(-1) }, device);
    expect(res.status, await res.clone().text()).toBe(204);
    return read(res);
  }
  const rightCode = (email: string) => totpAt(secrets.get(email) ?? "", step());
  /** Step two (also the step-up): a code that was not used yet opens the ADMIN session and ends the one that asked. */
  async function totp(s: Session, email: string, device: Device = {}): Promise<Session> {
    clock.advance(30_000);
    const res = await call(s, "POST", "/v1/admin/mfa/verify", { code: rightCode(email) }, device);
    expect(res.status, await res.clone().text()).toBe(204);
    return read(res);
  }
  async function staffSignIn(email: string, device: Device = {}): Promise<Session> {
    const s = await emailSignIn(email, device);
    if (!secrets.has(email)) {
      const res = await call(s, "POST", "/v1/admin/mfa/totp");
      expect(res.status, await res.clone().text()).toBe(200);
      secrets.set(email, ((await res.json()) as { secret: string }).secret);
    }
    return totp(s, email, device);
  }

  const tokenOf = (s: Session) => /__Host-maple_session=([^;]+)/.exec(s.cookie)?.[1];
  /** The row behind a cookie, read as the database owner. */
  async function rowOf(s: Session) {
    const { rows } = await db.owner.query<{ id: string; kind: string; revoked_at: Date | null; last_seen_at: Date; user_agent: string | null; ip: string | null }>(
      "SELECT id, kind, revoked_at, last_seen_at, user_agent, host(created_ip) AS ip FROM web_sessions WHERE token_hash = decode($1, 'hex')", [services.hashSession(tokenOf(s))]);
    if (!rows[0]) throw new Error("no session behind this cookie");
    return rows[0];
  }
  /** A session that exists without the sign-in steps: another browser of the same person, signed in some time ago. */
  async function plant(userId: string, kind: "ADMIN" | "MERCHANT" | "CUSTOMER", o: { agoMs?: number; idleMs?: number; ttlMs?: number; ua?: string; ip?: string } = {}): Promise<{ session: Session; id: string }> {
    const { token, hash } = services.crypto.issueSessionToken();
    const now = clock.now().getTime();
    const created = new Date(now - (o.agoMs ?? 0));
    const id = randomUUID();
    await db.owner.query(
      `INSERT INTO web_sessions (id, token_hash, user_id, kind, recent_auth_at, last_seen_at, expires_at, created_at, user_agent, created_ip) VALUES ($1, $2, $3, $4, $5, $6, $7, $5, $8, $9)`,
      [id, hash, userId, kind, created, new Date(now - (o.idleMs ?? 0)), new Date(now + (o.ttlMs ?? 8 * 3_600_000)), o.ua ?? null, o.ip ?? null]);
    const csrf = randomBytes(32).toString("base64url");
    return { id, session: { cookie: `__Host-maple_session=${token}; __Host-maple_csrf=${csrf}`, csrf } };
  }
  async function audit(action: string, targetId?: string): Promise<AuditLine[]> {
    const { rows } = await db.owner.query<AuditLine>(
      `SELECT actor_kind, actor_id, host(actor_ip) AS actor_ip, action, target_kind, target_id, before, after, reason FROM audit_log
        WHERE action = $1 AND ($2::text IS NULL OR target_id = $2) ORDER BY id`, [action, targetId ?? null]);
    return rows;
  }
  return { db, app, clock, services, call, emailSignIn, totp, staffSignIn, rightCode, rowOf, plant, audit, dispose: () => db.dispose() };
}
