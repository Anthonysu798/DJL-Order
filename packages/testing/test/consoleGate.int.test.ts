// The door in front of /v1/admin/* (09 §1, §12), over HTTP: a handler that forgets to ask who is calling is still closed,
// the public OpenAPI document never names the console, ADMIN_IP_ALLOWLIST, request limits, and what the audit log shows.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { codeOf, errorOf, openConsole, REASON, type Console, type Session } from "./console.fixture.ts";

type App = Console["app"];
type AuditRow = { action: string; actor_ip: string | null; at: string };
const OFFICE = "203.0.113.9";
let w: Console;
let admin: Session;
let ops: Session;

beforeAll(async () => {
  w = await openConsole();
  admin = await w.staffSignIn("admin@test.maple");
  ops = await w.staffSignIn("ops@test.maple");
});
afterAll(async () => { await w.dispose(); });
beforeEach(async () => { await w.db.owner.query("DELETE FROM rate_limit_windows"); }); // counted on the database's own clock

describe("a route that forgets to check", () => {
  let app: App;
  const get = (s: Session | null, path: string) => w.call(s, "GET", path, undefined, {}, app);

  beforeAll(() => {
    app = w.appWith({}, (a) => {
      a.get("/v1/admin/forgot-to-check", (c) => c.json({ secret: "staff only" }));
      a.post("/v1/admin/forgot-to-check", (c) => c.json({ secret: "staff only" }));
      a.get("/v1/admin/mfa/forgot-to-check", (c) => c.json({ secret: "before the second step" }));
    });
  });

  it("answers 404 to a stranger, a customer and someone who only runs a restaurant", async () => {
    const owner = await w.emailSignIn("owner@chatime.test");
    const customer = await w.emailSignIn("alice@test.maple");
    for (const who of [null, owner, customer]) {
      for (const path of ["/v1/admin/forgot-to-check", "/v1/admin/mfa/forgot-to-check"]) {
        const res = await get(who, path);
        expect([res.status, await codeOf(res)], path).toEqual([404, "NOT_FOUND"]);
        expect(await res.text()).not.toContain("secret");
      }
    }
    expect((await w.call(owner, "POST", "/v1/admin/forgot-to-check", {}, {}, app)).status).toBe(404);
  });

  it("answers 404 to staff before their second step, except where the second step is set up; then it opens", async () => {
    const mailbox = await w.emailSignIn("support@test.maple");
    expect((await get(mailbox, "/v1/admin/forgot-to-check")).status).toBe(404);
    expect(await (await get(mailbox, "/v1/admin/mfa/forgot-to-check")).json()).toEqual({ secret: "before the second step" });
    expect(await (await get(ops, "/v1/admin/forgot-to-check")).json()).toEqual({ secret: "staff only" });
    expect((await get(ops, "/v1/admin/forgot-to-check")).headers.get("cache-control")).toBe("no-store");
  });

  it("answers 404 again the moment the role is gone", async () => {
    await w.db.owner.query("UPDATE platform_roles SET revoked_at = now() WHERE user_id = $1", [await w.userId("ops@test.maple")]);
    expect((await get(ops, "/v1/admin/forgot-to-check")).status).toBe(404);
    expect((await get(ops, "/v1/admin/mfa/forgot-to-check")).status).toBe(404);
    await w.db.owner.query("UPDATE platform_roles SET revoked_at = NULL WHERE user_id = $1", [await w.userId("ops@test.maple")]);
  });
});

describe("the public OpenAPI document", () => {
  it("lists no staff path, tag or schema, and still lists everyone else's", async () => {
    const res = await w.app.request("/v1/openapi.json");
    const text = await res.clone().text();
    const doc = (await res.json()) as { paths: Record<string, Record<string, { tags?: string[] }>> };
    expect(Object.keys(doc.paths).filter((p) => p.startsWith("/v1/admin"))).toEqual([]);
    expect(Object.keys(doc.paths)).toEqual(expect.arrayContaining(["/healthz", "/v1/carts", "/v1/auth/otp/start", "/v1/merchant/onboarding"]));
    expect(Object.values(doc.paths).flatMap((p) => Object.values(p)).flatMap((op) => op.tags ?? [])).not.toContain("admin");
    expect(text).not.toMatch(/\/v1\/admin|reveal-pii|otpauth_uri|recent_auth_s/);
  });
});

describe("ADMIN_IP_ALLOWLIST", () => {
  let app: App;
  const from = (ip: string | null, s: Session | null, path = "/v1/admin/me", extra: Record<string, string> = {}) =>
    w.call(s, "GET", path, undefined, { ...(ip ? { "Fly-Client-IP": ip } : {}), ...extra }, app);

  beforeAll(() => { app = w.appWith({ ADMIN_IP_ALLOWLIST: "203.0.113.0/24, 2001:db8:40::/48", TRUSTED_IP_HEADER: "fly-client-ip" }); });

  it("lets staff in from a listed address, in either family", async () => {
    for (const ip of [OFFICE, "::ffff:203.0.113.200", "2001:db8:40:1::7"]) expect((await from(ip, admin)).status, ip).toBe(200);
  });

  it("answers 404 to staff from anywhere else, and never believes X-Forwarded-For", async () => {
    for (const ip of ["198.51.100.1", "203.0.114.9", "2001:db8:41::7", null]) expect((await from(ip, admin)).status, String(ip)).toBe(404);
    expect((await from("198.51.100.1", admin, "/v1/admin/me", { "X-Forwarded-For": OFFICE })).status).toBe(404);
    expect((await from(null, admin, "/v1/admin/me", { "X-Forwarded-For": OFFICE })).status).toBe(404);
    expect((await from("198.51.100.1", admin, "/v1/admin/staff")).status).toBe(404);
  });

  it("covers only the console: everything else answers as before", async () => {
    expect((await from("198.51.100.1", null, "/healthz")).status).toBe(200);
    expect((await from("198.51.100.1", admin, "/v1/auth/passkeys")).status).toBe(200);
  });
});

describe("request limits", () => {
  const badCheck = (s: Session, app: App, ip?: string) => w.call(s, "POST", "/v1/admin/mfa/passkeys/check", {}, ip ? { "Fly-Client-IP": ip } : {}, app);

  it("a session answers the second step ten times a minute; the eleventh waits, whatever it sent", async () => {
    const s = await w.emailSignIn("support@test.maple");
    for (let i = 0; i < 10; i++) expect((await badCheck(s, w.app)).status).toBe(400);
    const over = await badCheck(s, w.app);
    expect(over.status).toBe(429);
    expect(await errorOf(over)).toMatchObject({ code: "RATE_LIMITED", retryable: true });
    expect((await errorOf(over))?.details?.["retry_after_s"]).toBeLessThanOrEqual(60);
    expect(await codeOf(await w.call(s, "POST", "/v1/admin/mfa/verify", { code: "000000" }))).toBe("RATE_LIMITED"); // codes and passkeys count together
    expect((await w.call(s, "GET", "/v1/admin/me")).status).toBe(200); // the page that says what to do still loads
  });

  it("an address answers the second step ten times a minute across sessions; another address is not held up", async () => {
    const app = w.appWith({ TRUSTED_IP_HEADER: "fly-client-ip" });
    const [a, b] = [await w.emailSignIn("support@test.maple"), await w.emailSignIn("ops@test.maple")];
    for (let i = 0; i < 6; i++) expect((await badCheck(a, app, OFFICE)).status).toBe(400);
    for (let i = 0; i < 4; i++) expect((await badCheck(b, app, OFFICE)).status).toBe(400);
    expect((await badCheck(b, app, OFFICE)).status).toBe(429);
    expect((await badCheck(b, app, "198.51.100.77")).status).toBe(400);
    const keys = (await w.db.owner.query<{ key: string }>("SELECT key FROM rate_limit_windows WHERE key LIKE 'admin.%'")).rows.map((r) => r.key);
    expect(keys.filter((k) => k.startsWith("admin.mfa.ip:"))).toHaveLength(2);
    expect(JSON.stringify(keys)).not.toMatch(/203\.0\.113|198\.51\.100/);
  });

  it("a session makes 600 requests a minute; the next waits, and other sessions carry on", async () => {
    const mine = await w.staffSignIn("ops@test.maple");
    const hit = () => w.call(mine, "GET", "/v1/admin/passkeys");
    const first = await hit();
    expect(first.status, await first.clone().text()).toBe(200);
    const statuses = new Set<number>();
    for (let done = 1; done < 600; done += 40) for (const res of await Promise.all(Array.from({ length: Math.min(40, 600 - done) }, hit))) statuses.add(res.status);
    expect([...statuses]).toEqual([200]);
    const over = await hit();
    expect(over.status).toBe(429);
    expect(await errorOf(over)).toMatchObject({ code: "RATE_LIMITED", retryable: true });
    expect((await w.call(admin, "GET", "/v1/admin/passkeys")).status).toBe(200);
  }, 120_000); // 600 real requests: slow on a busy machine, and the limit itself does not depend on the pace
});

describe("reading the audit log", () => {
  const page = async (query: string, s = admin) => ((await (await w.call(s, "GET", `/v1/admin/audit${query}`)).json()) as { rows: AuditRow[] }).rows;

  it("shows the address a change came from, to ADMINs only", async () => {
    const app = w.appWith({ TRUSTED_IP_HEADER: "fly-client-ip" });
    admin = await w.staffSignIn("admin@test.maple");
    const res = await w.call(admin, "POST", "/v1/admin/staff", { email: "night.shift@example.test", role: "SUPPORT", reason: REASON }, { "Fly-Client-IP": OFFICE }, app);
    expect(res.status, await res.clone().text()).toBe(200);
    expect((await page("?action=staff.grant"))[0]).toMatchObject({ action: "staff.grant", actor_ip: OFFICE });
    expect((await page("?action=auth.admin_session"))[0]).toMatchObject({ actor_ip: null }); // in-process calls have no socket
    expect((await w.call(ops, "GET", "/v1/admin/audit")).status).toBe(403);
  });

  it("keeps to the days or instants asked for, and refuses a window that ends before it starts", async () => {
    w.clock.advance(3 * 86_400_000); // 24 December
    admin = await w.staffSignIn("admin@test.maple");
    const hire = (await w.db.owner.query<{ id: string }>("SELECT id FROM users WHERE email = 'night.shift@example.test'")).rows[0]?.id;
    expect((await w.call(admin, "PUT", `/v1/admin/staff/${hire}/role`, { role: "OPS", reason: REASON })).status).toBe(200);
    const actions = async (query: string) => (await page(`?action=staff.&${query}`)).map((r) => r.action);
    expect(await actions("")).toEqual(["staff.role", "staff.grant"]);
    expect(await actions("from=2026-12-24")).toEqual(["staff.role"]);
    expect(await actions("to=2026-12-21")).toEqual(["staff.grant"]);
    expect(await actions("from=2026-12-21&to=2026-12-24")).toEqual(["staff.role", "staff.grant"]);
    expect(await actions("from=2026-12-22&to=2026-12-23")).toEqual([]);
    const at = (await page("?action=staff.role"))[0]?.at ?? "";
    expect(await actions(`from=${encodeURIComponent(at)}&to=${encodeURIComponent(at)}`)).toEqual(["staff.role"]);
    expect(await actions(`to=${encodeURIComponent(new Date(Date.parse(at) - 1).toISOString())}`)).toEqual(["staff.grant"]);
    expect(await actions(`from=${encodeURIComponent("2026-12-24T00:00:00-05:00")}`)).toEqual(["staff.role"]);
    for (const bad of ["from=2026-12-24&to=2026-12-21", "from=yesterday", "to=2026-02-30", "from=2026-12-24T10:00:00", "from=24/12/2026"]) {
      expect((await w.call(admin, "GET", `/v1/admin/audit?${bad}`)).status, bad).toBe(400);
      expect((await w.call(admin, "GET", `/v1/admin/audit/export?${bad}`)).status, bad).toBe(400);
    }
  });

  it("the CSV has the address column, keeps to the same window, and records what was asked for", async () => {
    const res = await w.call(admin, "GET", "/v1/admin/audit/export?action=staff.&from=2026-12-24");
    expect(res.status, await res.clone().text()).toBe(200);
    const lines = (await res.text()).trim().split("\r\n");
    expect(lines[0]).toBe("id,at,actor_kind,actor,actor_ip,action,target_kind,target_id,reason,before,after,request_id");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("staff.role");
    const all = (await (await w.call(admin, "GET", "/v1/admin/audit/export?action=staff.grant")).text()).trim().split("\r\n");
    expect(all[1]?.split(",")[4]).toBe(OFFICE);
    const exported = (await w.db.owner.query("SELECT after FROM audit_log WHERE action = 'audit.export' ORDER BY id")).rows;
    expect(exported[0]).toEqual({ after: { action: "staff.", from: "2026-12-24", rows: 1 } });
  });
});
