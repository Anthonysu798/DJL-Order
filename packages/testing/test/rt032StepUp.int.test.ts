// RT-032 (specs/14 §4), on the staff console: a sensitive change with a session that proved the person more than five
// minutes ago is refused with STEP_UP_REQUIRED, and nothing is written, sent or shown. A fresh email sign-in without the
// second step is no proof either.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { codeOf, openConsole, REASON, type Console, type Session } from "./console.fixture.ts";

const NO_ORDER = "00000000-0000-7000-8000-00000000abcd";
const OFF = { scope_kind: "GLOBAL", scope_value: "*", enabled: false, reason: REASON };
let w: Console;
let admin: Session;
let ops: Session;
let support: Session;
let target = "";

/** Everything a sensitive call could have changed or queued. */
const state = async () => JSON.stringify([
  (await w.db.owner.query("SELECT user_id, role, mfa_enrolled_at, revoked_at FROM platform_roles ORDER BY user_id")).rows,
  (await w.db.owner.query("SELECT key, scope_kind, scope_value, enabled FROM capabilities ORDER BY key, scope_kind, scope_value")).rows,
  await w.count("audit_log"), await w.count("outbox"), await w.count("users"), await w.count("admin_totp"), await w.count("web_sessions WHERE revoked_at IS NULL"),
]);
const sensitive = (): [string, Promise<Response>][] => [
  ["switch off (ADMIN)", w.call(admin, "PUT", "/v1/admin/capabilities/orders.new", OFF)],
  ["switch off (OPS)", w.call(ops, "PUT", "/v1/admin/capabilities/orders.new", OFF)],
  ["give a role", w.call(admin, "POST", "/v1/admin/staff", { email: "friend@example.test", role: "ADMIN", reason: REASON })],
  ["change a role", w.call(admin, "PUT", `/v1/admin/staff/${target}/role`, { role: "ADMIN", reason: REASON })],
  ["take a role away", w.call(admin, "POST", `/v1/admin/staff/${target}/revoke`, { reason: REASON })],
  ["reset a sign-in", w.call(admin, "POST", `/v1/admin/staff/${target}/reset`, { reason: REASON })],
  ["reveal a phone number (ADMIN)", w.call(admin, "POST", `/v1/admin/orders/${NO_ORDER}/reveal-pii`, { field: "PHONE", reason: REASON })],
  ["reveal an email (OPS)", w.call(ops, "POST", `/v1/admin/orders/${NO_ORDER}/reveal-pii`, { field: "EMAIL", reason: REASON })],
  ["reveal a phone number (SUPPORT)", w.call(support, "POST", `/v1/admin/orders/${NO_ORDER}/reveal-pii`, { field: "PHONE", reason: REASON })],
  ["export the audit log", w.call(admin, "GET", "/v1/admin/audit/export")],
  ["export part of the audit log", w.call(admin, "GET", "/v1/admin/audit/export?action=staff.&from=2026-12-01")],
];

beforeAll(async () => {
  w = await openConsole();
  support = await w.staffSignIn("support@test.maple");
  ops = await w.staffSignIn("ops@test.maple");
  admin = await w.staffSignIn("admin@test.maple");
  target = await w.userId("support@test.maple");
});
afterAll(async () => { await w.dispose(); });

describe("RT-032: step-up bypass on the staff console", () => {
  it("RT-032: a session proven over five minutes ago is refused by every sensitive route, and nothing is written", async () => {
    w.clock.advance(5 * 60_000 + 1_000);
    const before = await state();
    for (const [what, call] of sensitive()) {
      const res = await call;
      expect([res.status, await codeOf(res)], what).toEqual([401, "STEP_UP_REQUIRED"]);
      expect(await res.text(), what).not.toMatch(/staff|phone|@/i);
    }
    expect(await state()).toBe(before);
  });

  it("RT-032: reading pages, or asking who you are, does not renew the proof", async () => {
    for (const path of ["/v1/admin/me", "/v1/admin/staff", "/v1/admin/audit", "/v1/admin/capabilities"]) expect((await w.call(admin, "GET", path)).status, path).toBe(200);
    expect(await (await w.call(admin, "GET", "/v1/admin/me")).json()).toMatchObject({ ready: true, recent_auth_s: 0 });
    expect(await codeOf(await w.call(admin, "PUT", "/v1/admin/capabilities/orders.new", OFF))).toBe("STEP_UP_REQUIRED");
    expect(await codeOf(await w.call(admin, "GET", "/v1/admin/audit/export"))).toBe("STEP_UP_REQUIRED");
  });

  it("RT-032: a new email sign-in is fresh but is not the second step: the console stays shut", async () => {
    const before = await state();
    const mailbox = await w.emailSignIn("admin@test.maple");
    const after = JSON.parse(await state()) as unknown[];
    expect(after.slice(0, 5)).toEqual((JSON.parse(before) as unknown[]).slice(0, 5)); // only a session was added
    const tries: Promise<Response>[] = [
      w.call(mailbox, "PUT", "/v1/admin/capabilities/orders.new", OFF), w.call(mailbox, "POST", `/v1/admin/staff/${target}/revoke`, { reason: REASON }),
      w.call(mailbox, "POST", `/v1/admin/orders/${NO_ORDER}/reveal-pii`, { field: "PHONE", reason: REASON }), w.call(mailbox, "GET", "/v1/admin/audit/export"),
    ];
    for (const res of await Promise.all(tries)) expect(res.status).toBe(404);
    expect((JSON.parse(await state()) as unknown[]).slice(0, 5)).toEqual(after.slice(0, 5));
  });

  it("RT-032: after a new code the same calls go through, so the refusals above were about the proof", async () => {
    admin = await w.staffSignIn("admin@test.maple");
    const off = await w.call(admin, "PUT", "/v1/admin/capabilities/orders.new", OFF);
    expect(off.status, await off.clone().text()).toBe(200);
    const csv = await w.call(admin, "GET", "/v1/admin/audit/export");
    expect([csv.status, csv.headers.get("content-type")]).toEqual([200, "text/csv; charset=utf-8"]);
    expect((await w.call(admin, "POST", `/v1/admin/orders/${NO_ORDER}/reveal-pii`, { field: "PHONE", reason: REASON })).status).toBe(404); // past the proof: no such order
    expect((await w.call(admin, "PUT", `/v1/admin/staff/${target}/role`, { role: "OPS", reason: REASON })).status).toBe(200);
    expect(await w.count("audit_log WHERE action IN ('capability.set', 'audit.export', 'staff.role')")).toBe(3);
  });
});
