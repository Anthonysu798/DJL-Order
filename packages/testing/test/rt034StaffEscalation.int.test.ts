// RT-034 (specs/14 §4): privilege escalation on the staff console. A role below ADMIN can't touch roles, nobody changes
// their own, the console never loses its last ADMIN, and a session from before a role was taken away opens nothing.
import { changeStaffRole, revokeStaffRole, type AdminActor } from "@maple/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { codeOf, openConsole, reasonOf, REASON, type Console, type Session } from "./console.fixture.ts";

let w: Console;
let admin: Session;
let ids: Record<"admin" | "ops" | "support" | "finance", string>;
const lower: Record<string, Session> = {};

const roles = async () => JSON.stringify((await w.db.owner.query("SELECT user_id, role, revoked_at FROM platform_roles ORDER BY user_id")).rows);
const written = async () => [await roles(), await w.count("audit_log WHERE action LIKE 'staff.%' OR action = 'admin.mfa_reset'"), await w.count("users"), await w.count("outbox WHERE topic = 'admin.alert'")];
const staffWrites = (s: Session | null, email: string): [string, Promise<Response>][] => [
  ["read the list", w.call(s, "GET", "/v1/admin/staff")],
  ["make themselves ADMIN by address", w.call(s, "POST", "/v1/admin/staff", { email, role: "ADMIN", reason: REASON })],
  ["make a friend ADMIN", w.call(s, "POST", "/v1/admin/staff", { email: "friend@example.test", role: "ADMIN", reason: REASON })],
  ["make themselves ADMIN by id", w.call(s, "PUT", `/v1/admin/staff/${ids.ops}/role`, { role: "ADMIN", reason: REASON })],
  ["demote the ADMIN", w.call(s, "PUT", `/v1/admin/staff/${ids.admin}/role`, { role: "SUPPORT", reason: REASON })],
  ["take the ADMIN's role away", w.call(s, "POST", `/v1/admin/staff/${ids.admin}/revoke`, { reason: REASON })],
  ["reset the ADMIN's sign-in", w.call(s, "POST", `/v1/admin/staff/${ids.admin}/reset`, { reason: REASON })],
];

beforeAll(async () => {
  w = await openConsole();
  ids = { admin: await w.userId("admin@test.maple"), ops: await w.userId("ops@test.maple"), support: await w.userId("support@test.maple"), finance: await w.userId("bob@test.maple") };
  await w.db.owner.query("INSERT INTO platform_roles (user_id, role) VALUES ($1, 'FINANCE')", [ids.finance]);
  for (const [role, email] of [["SUPPORT", "support@test.maple"], ["OPS", "ops@test.maple"], ["FINANCE", "bob@test.maple"]] as const) lower[role] = await w.staffSignIn(email);
  admin = await w.staffSignIn("admin@test.maple");
});
afterAll(async () => { await w.dispose(); });

describe("RT-034: privilege escalation on the staff console", () => {
  it("RT-034: SUPPORT, OPS and FINANCE can't read the staff list or give, change, take away or reset any role", async () => {
    const before = await written();
    for (const [role, s] of Object.entries(lower)) {
      const email = role === "FINANCE" ? "bob@test.maple" : `${role.toLowerCase()}@test.maple`;
      for (const [what, call] of staffWrites(s, email)) {
        const res = await call;
        expect([res.status, await codeOf(res)], `${role}: ${what}`).toEqual([403, "ROLE_NOT_ALLOWED"]);
      }
    }
    expect(await written()).toEqual(before);
  });

  it("RT-034: someone without a role, or staff before their second step, finds no such routes", async () => {
    const before = await written();
    const callers: [string, Session | null][] = [["nobody", null], ["a restaurant owner", await w.emailSignIn("owner@chatime.test")], ["a customer", await w.emailSignIn("alice@test.maple")], ["OPS by email only", await w.emailSignIn("ops@test.maple")]];
    for (const [who, s] of callers) {
      for (const [what, call] of staffWrites(s, "owner@chatime.test")) expect((await call).status, `${who}: ${what}`).toBe(404);
    }
    expect(await written()).toEqual(before);
  });

  it("RT-034: a role is one of four, and a body can't carry its own second step or grantor", async () => {
    const before = await written();
    const tries = [
      { email: "friend@example.test", role: "SUPERADMIN", reason: REASON }, { email: "friend@example.test", role: "admin", reason: REASON }, { email: "friend@example.test", role: ["ADMIN"], reason: REASON },
      { email: "friend@example.test", role: "SUPPORT", reason: REASON, mfa_enrolled_at: "2026-01-01T00:00:00Z" }, { email: "friend@example.test", role: "SUPPORT", reason: REASON, granted_by: ids.admin },
      { email: "friend@example.test", role: "SUPPORT", reason: REASON, user_id: ids.admin }, { email: "friend@example.test", role: "SUPPORT" },
    ];
    for (const body of tries) expect((await w.call(admin, "POST", "/v1/admin/staff", body)).status, JSON.stringify(body)).toBe(400);
    expect((await w.call(admin, "PUT", `/v1/admin/staff/${ids.ops}/role`, { role: "ROOT", reason: REASON })).status).toBe(400);
    expect((await w.call(admin, "PUT", `/v1/admin/staff/${ids.ops}/role`, { role: "ADMIN", reason: REASON, revoked_at: null })).status).toBe(400);
    expect(await written()).toEqual(before);
  });

  it("RT-034: an ADMIN can't change, take away or give again their own role, however the address is written", async () => {
    const before = await written();
    const own = [
      w.call(admin, "PUT", `/v1/admin/staff/${ids.admin}/role`, { role: "SUPPORT", reason: REASON }), w.call(admin, "PUT", `/v1/admin/staff/${ids.admin}/role`, { role: "ADMIN", reason: REASON }),
      w.call(admin, "POST", `/v1/admin/staff/${ids.admin}/revoke`, { reason: REASON }), w.call(admin, "POST", "/v1/admin/staff", { email: "admin@test.maple", role: "ADMIN", reason: REASON }),
      w.call(admin, "POST", "/v1/admin/staff", { email: "Admin@Test.Maple", role: "SUPPORT", reason: REASON }),
    ];
    for (const res of await Promise.all(own)) expect([res.status, await codeOf(res), await reasonOf(res)]).toEqual([403, "ROLE_NOT_ALLOWED", "OWN_ROLE"]);
    expect(await written()).toEqual(before);
  });

  it("RT-034: a given role is no role before the second step is set up", async () => {
    expect((await w.call(admin, "POST", "/v1/admin/staff", { email: "second.admin@example.test", role: "ADMIN", reason: REASON })).status).toBe(200);
    const mailbox = await w.emailSignIn("second.admin@example.test");
    expect(await (await w.call(mailbox, "GET", "/v1/admin/me")).json()).toMatchObject({ role: "ADMIN", enrolled: false, ready: false });
    for (const [what, call] of staffWrites(mailbox, "second.admin@example.test")) expect((await call).status, what).toBe(404);
    expect((await w.call(admin, "POST", `/v1/admin/staff/${await w.userId("second.admin@example.test")}/revoke`, { reason: REASON })).status).toBe(200);
  });

  it("RT-034: a session from before a demotion loses the ADMIN routes at once; from before a revocation it opens nothing, even after the role is given again", async () => {
    expect((await w.call(admin, "PUT", `/v1/admin/staff/${ids.support}/role`, { role: "ADMIN", reason: REASON })).status).toBe(200);
    const old = lower["SUPPORT"] ?? null;
    expect((await w.call(old, "GET", "/v1/admin/staff")).status).toBe(200);
    expect((await w.call(admin, "PUT", `/v1/admin/staff/${ids.support}/role`, { role: "SUPPORT", reason: REASON })).status).toBe(200);
    for (const [what, call] of staffWrites(old, "support@test.maple")) expect((await call).status, what).toBe(403);

    expect((await w.call(admin, "POST", `/v1/admin/staff/${ids.support}/revoke`, { reason: REASON })).status).toBe(200);
    const shut = async (s: Session | null, why: string) => {
      for (const [method, path] of [["GET", "/v1/admin/me"], ["GET", "/v1/admin/support/cases"], ["POST", "/v1/admin/mfa/totp"], ["POST", "/v1/admin/mfa/passkeys/options"]] as const) {
        expect((await w.call(s, method, path)).status, `${why}: ${path}`).toBe(404);
      }
      for (const [what, call] of staffWrites(s, "support@test.maple")) expect((await call).status, `${why}: ${what}`).toBe(404);
    };
    await shut(old, "old session");
    expect((await w.call(old, "GET", "/v1/auth/passkeys")).status).toBe(401); // signed out everywhere, not only in the console
    const mailbox = await w.emailSignIn("support@test.maple");
    await shut(mailbox, "new email sign-in");
    expect((await w.call(mailbox, "GET", "/v1/auth/passkeys")).status).toBe(200); // still a person with an account
    expect((await w.call(admin, "POST", "/v1/admin/staff", { email: "support@test.maple", role: "ADMIN", reason: REASON })).status).toBe(200);
    await shut(old, "old session after the role came back");
    expect((await w.call(admin, "POST", `/v1/admin/staff/${ids.support}/revoke`, { reason: REASON })).status).toBe(200);
  });

  it("RT-034: the last ADMIN can't be demoted or taken away, even by a caller whose own ADMIN role just ended", async () => {
    const deps = { pool: w.admin.pool, clock: w.clock };
    // What a request looks like that was let in as ADMIN a moment before that role was changed (the role is read first).
    const wasAdmin: AdminActor = { userId: ids.ops, role: "ADMIN", requestId: "req_rt034", ip: null, recentAuthAt: w.clock.now() };
    const before = await written();
    await expect(revokeStaffRole(deps, wasAdmin, ids.admin, REASON)).rejects.toMatchObject({ code: "INVALID_TRANSITION", details: { reason: "LAST_ADMIN" } });
    await expect(changeStaffRole(deps, wasAdmin, ids.admin, "SUPPORT", REASON)).rejects.toMatchObject({ code: "INVALID_TRANSITION", details: { reason: "LAST_ADMIN" } });
    await expect(revokeStaffRole(deps, wasAdmin, ids.finance, REASON)).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(changeStaffRole(deps, wasAdmin, ids.finance, "ADMIN", REASON)).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    expect(await written()).toEqual(before);
  });

  it("RT-034: two ADMINs who take each other's role away at the same moment leave exactly one", async () => {
    expect((await w.call(admin, "PUT", `/v1/admin/staff/${ids.ops}/role`, { role: "ADMIN", reason: REASON })).status).toBe(200);
    const other = await w.staffSignIn("ops@test.maple");
    admin = await w.staffSignIn("admin@test.maple");
    const [a, b] = await Promise.all([
      w.call(admin, "POST", `/v1/admin/staff/${ids.ops}/revoke`, { reason: REASON }), w.call(other, "POST", `/v1/admin/staff/${ids.admin}/revoke`, { reason: REASON }),
    ]);
    expect([a.status, b.status].filter((s) => s === 200)).toHaveLength(1);
    const lost = a.status === 200 ? b : a;
    expect([404, 409]).toContain(lost.status); // 409 LAST_ADMIN when it waited for the other; 404 when its own role was already gone
    if (lost.status === 409) expect(await reasonOf(lost)).toBe("LAST_ADMIN");
    expect(await w.count("platform_roles WHERE role = 'ADMIN' AND revoked_at IS NULL")).toBe(1);
  });
});
