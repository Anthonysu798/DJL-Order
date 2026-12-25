// Who is staff, over HTTP (09 §1, §12): an ADMIN gives a role, changes it and takes it away. Each is audited, every ADMIN
// is told, emails stay masked, and the new person must set up a second step before the role counts.
import { sendAdminAlert, totpAt, type NotifyDeps } from "@maple/core";
import { MemoryNotifier } from "@maple/adapters";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { codeOf, openConsole, reasonOf, REASON, type Console, type Session } from "./console.fixture.ts";

type Staff = { user_id: string; name: string | null; email_masked: string | null; role: string; is_me: boolean; totp: boolean; passkeys: number };
const HIRE = "new.hire@example.test";
let w: Console;
let admin: Session;
let hireId = "";

const staffOf = async (res: Response) => ((await res.json()) as { staff: Staff[] }).staff;
const grant = (s: Session | null, email: string, role: string, reason = REASON) => w.call(s, "POST", "/v1/admin/staff", { email, role, reason });
const setRole = (s: Session | null, id: string, role: string) => w.call(s, "PUT", `/v1/admin/staff/${id}/role`, { role, reason: REASON });
const revoke = (s: Session | null, id: string) => w.call(s, "POST", `/v1/admin/staff/${id}/revoke`, { reason: REASON });
/** Templates ending in `_you` go to the person the change is about; the others to every ADMIN. */
const toPerson = (m: { subject: string | null }) => m.subject?.endsWith("_you") === true;
const audit = async (action: string) => (await w.db.owner.query<{ target_id: string; before: unknown; after: unknown; reason: string; actor_id: string }>(
  "SELECT target_id, before, after, reason, actor_id FROM audit_log WHERE action = $1 ORDER BY id", [action])).rows;

beforeAll(async () => {
  w = await openConsole();
  admin = await w.staffSignIn("admin@test.maple");
});
afterAll(async () => { await w.dispose(); });

describe("giving a role", () => {
  it("makes an account for a new address, without a name, and answers the staff list with the email masked", async () => {
    const res = await grant(admin, "New.Hire@Example.TEST", "FINANCE");
    expect(res.status, await res.clone().text()).toBe(200);
    const text = await res.clone().text();
    const row = (await staffOf(res)).find((s) => s.role === "FINANCE");
    expect(row).toMatchObject({ name: null, email_masked: "n•••@example.test", is_me: false, totp: false, passkeys: 0 });
    expect(text).not.toContain(HIRE);
    hireId = row?.user_id ?? "";
    const user = (await w.db.owner.query("SELECT email, email_hash IS NOT NULL AS hashed, display_name, status, locale, auth_subject FROM users WHERE id = $1", [hireId])).rows[0];
    expect(user).toEqual({ email: HIRE, hashed: true, display_name: null, status: "ACTIVE", locale: "en-CA", auth_subject: `maple-otp|${hireId}` });
    const role = (await w.db.owner.query("SELECT role, mfa_enrolled_at, granted_by, granted_at, revoked_at FROM platform_roles WHERE user_id = $1", [hireId])).rows[0];
    expect(role).toEqual({ role: "FINANCE", mfa_enrolled_at: null, granted_by: await w.userId("admin@test.maple"), granted_at: w.clock.now(), revoked_at: null });
  });

  it("is audited with the reason and no address, and queues an alert for every ADMIN", async () => {
    const rows = await audit("staff.grant");
    expect(rows).toEqual([{ target_id: hireId, before: null, after: { role: "FINANCE", new_account: true }, reason: REASON, actor_id: await w.userId("admin@test.maple") }]);
    expect(JSON.stringify(rows)).not.toContain("example.test");
    const queued = (await w.db.owner.query("SELECT payload FROM outbox WHERE topic = 'admin.alert' AND effect_key LIKE 'staff-granted:%'")).rows;
    expect(queued).toEqual([{ payload: { template: "admin.staff_granted", fallback: "admin.switch_on", key: "staff.role:FINANCE", scope: hireId, actor: await w.userId("admin@test.maple") } }]);
  });

  it("the new person signs in by email, sees what to set up, and reaches the console only after the second step", async () => {
    const mailbox = await w.emailSignIn(HIRE);
    expect(await (await w.call(mailbox, "GET", "/v1/admin/me")).json()).toMatchObject({ role: "FINANCE", enrolled: false, totp: false, passkeys: 0, ready: false });
    expect((await w.call(mailbox, "GET", "/v1/admin/fee-policies")).status).toBe(404);
    const hire = await w.staffSignIn(HIRE);
    expect(await (await w.call(hire, "GET", "/v1/admin/me")).json()).toMatchObject({ role: "FINANCE", enrolled: true, ready: true });
    expect((await w.call(hire, "GET", "/v1/admin/fee-policies")).status).toBe(200);
    expect((await w.call(hire, "GET", "/v1/admin/staff")).status).toBe(403);
  });

  it("an existing account keeps its name; someone who has a role is changed, not given another", async () => {
    const res = await grant(admin, "bob@test.maple", "SUPPORT");
    expect((await staffOf(res)).find((s) => s.name === "Bob")).toMatchObject({ role: "SUPPORT", email_masked: "b•••@test.maple" });
    expect((await audit("staff.grant")).at(-1)).toMatchObject({ after: { role: "SUPPORT", new_account: false } });
    const again = await grant(admin, "BOB@test.maple", "OPS");
    expect([again.status, await codeOf(again), await reasonOf(again)]).toEqual([409, "INVALID_TRANSITION", "ALREADY_STAFF"]);
    expect(await w.count("users WHERE email = 'bob@test.maple'")).toBe(1);
  });

  it("refuses a bad address, a short reason, an unknown role or key, a missing Idempotency-Key, and a locked account", async () => {
    expect((await grant(admin, "not-an-address", "OPS")).status).toBe(400);
    expect((await grant(admin, "x@example.test", "OPS", "too short")).status).toBe(400);
    expect((await grant(admin, "x@example.test", "OWNER")).status).toBe(400);
    expect((await w.call(admin, "POST", "/v1/admin/staff", { email: "x@example.test", role: "OPS", reason: REASON, mfa_enrolled_at: "2026-01-01T00:00:00Z" })).status).toBe(400);
    expect((await w.call(admin, "POST", "/v1/admin/staff", { email: "x@example.test", role: "OPS", reason: REASON }, { "Idempotency-Key": "" })).status).toBe(400);
    await w.db.owner.query("UPDATE users SET status = 'LOCKED', version = version + 1 WHERE email = 'alice@test.maple'");
    const locked = await grant(admin, "alice@test.maple", "OPS");
    expect([locked.status, await reasonOf(locked)]).toEqual([409, "ACCOUNT_NOT_ACTIVE"]);
    await w.db.owner.query("UPDATE users SET status = 'ACTIVE', version = version + 1 WHERE email = 'alice@test.maple'");
    expect(await w.count("users WHERE email = 'x@example.test'")).toBe(0);
    expect(await w.count("platform_roles WHERE user_id = $1", [await w.userId("alice@test.maple")])).toBe(0);
  });
});

describe("changing a role", () => {
  it("works at once, is audited with before and after, and the same role again changes nothing", async () => {
    const hire = await w.staffSignIn(HIRE);
    const res = await setRole(admin, hireId, "OPS");
    expect(res.status, await res.clone().text()).toBe(200);
    expect((await staffOf(res)).find((s) => s.user_id === hireId)?.role).toBe("OPS");
    expect((await w.call(hire, "GET", "/v1/admin/fee-policies")).status).toBe(403); // FINANCE no more
    expect((await w.call(hire, "GET", "/v1/admin/capabilities")).status).toBe(200);
    expect(await audit("staff.role")).toMatchObject([{ target_id: hireId, before: { role: "FINANCE" }, after: { role: "OPS" }, reason: REASON }]);
    expect((await setRole(admin, hireId, "OPS")).status).toBe(200);
    expect(await audit("staff.role")).toHaveLength(1);
    expect(await w.count("outbox WHERE effect_key LIKE 'staff-role_changed:%'")).toBe(1);
  });

  it("answers 404 for someone who is not staff, and 400 for an id that is not one", async () => {
    expect((await setRole(admin, await w.userId("alice@test.maple"), "OPS")).status).toBe(404);
    expect((await setRole(admin, "00000000-0000-7000-8000-00000000ffff", "OPS")).status).toBe(404);
    expect((await revoke(admin, "00000000-0000-7000-8000-00000000ffff")).status).toBe(404);
    expect((await setRole(admin, "me", "OPS")).status).toBe(400);
  });
});

describe("taking a role away", () => {
  let old: Session;

  it("ends every session and the second step, and the person is no longer on the list", async () => {
    old = await w.staffSignIn(HIRE);
    const res = await revoke(admin, hireId);
    expect(res.status, await res.clone().text()).toBe(200);
    expect((await staffOf(res)).some((s) => s.user_id === hireId)).toBe(false);
    for (const path of ["/v1/admin/me", "/v1/admin/capabilities"]) expect((await w.call(old, "GET", path)).status, path).toBe(404);
    expect(await w.count("web_sessions WHERE user_id = $1 AND revoked_at IS NULL", [hireId])).toBe(0);
    expect(await w.count("admin_totp WHERE user_id = $1", [hireId])).toBe(0);
    expect((await w.db.owner.query("SELECT revoked_at FROM platform_roles WHERE user_id = $1", [hireId])).rows[0].revoked_at).toEqual(w.clock.now());
    expect(await audit("staff.revoke")).toMatchObject([{ target_id: hireId, before: { role: "OPS" }, after: { role: null }, reason: REASON }]);
  });

  it("a new email sign-in finds no console (a revoked role is no role), and a second revoke finds nobody", async () => {
    const mailbox = await w.emailSignIn(HIRE);
    for (const [method, path] of [["GET", "/v1/admin/me"], ["POST", "/v1/admin/mfa/totp"], ["GET", "/v1/admin/capabilities"]] as const) expect((await w.call(mailbox, method, path)).status, path).toBe(404);
    expect((await revoke(admin, hireId)).status).toBe(404);
    expect((await setRole(admin, hireId, "OPS")).status).toBe(404);
  });

  it("the same person can be given a role again and sets up a second step anew: the old authenticator opens nothing", async () => {
    const res = await grant(admin, HIRE, "SUPPORT");
    expect((await staffOf(res)).find((s) => s.user_id === hireId)).toMatchObject({ role: "SUPPORT", totp: false, passkeys: 0 });
    expect((await audit("staff.grant")).at(-1)).toMatchObject({ before: { role: "OPS", revoked: true }, after: { role: "SUPPORT", new_account: false } });
    const mailbox = await w.emailSignIn(HIRE);
    expect(await (await w.call(mailbox, "GET", "/v1/admin/me")).json()).toMatchObject({ role: "SUPPORT", enrolled: false, ready: false });
    w.clock.advance(30_000);
    const stale = await w.call(mailbox, "POST", "/v1/admin/mfa/verify", { code: totpAt(w.secretOf(HIRE) ?? "", BigInt(Math.floor(w.clock.now().getTime() / 30_000))) });
    expect(await codeOf(stale)).toBe("OTP_INVALID");
    expect((await w.call(mailbox, "GET", "/v1/admin/support/cases")).status).toBe(404);
  });
});

describe("telling the person", () => {
  const mine = (sent: Awaited<ReturnType<Console["alerts"]>>, to: string) => sent.filter((m) => m.to === to).map((m) => [m.subject, JSON.parse(m.body)]);

  it("queues one email per change with the person's id and the role, and nothing else: no address, no reason", async () => {
    const queued = (await w.db.owner.query<{ topic: string; effect_key: string; payload: Record<string, unknown> }>(
      "SELECT topic, effect_key, payload FROM outbox WHERE effect_key LIKE 'staff-notice-%' AND aggregate_id = $1 ORDER BY id", [hireId])).rows;
    expect(queued.map((q) => [q.topic, q.effect_key.split(":")[0], q.payload])).toEqual([
      ["admin.alert", "staff-notice-granted", { template: "admin.staff_granted_you", key: "FINANCE", scope: hireId }],
      ["admin.alert", "staff-notice-role_changed", { template: "admin.staff_role_changed_you", key: "OPS", scope: hireId }], // the same role again queued nothing
      ["admin.alert", "staff-notice-revoked", { template: "admin.staff_revoked_you", key: "OPS", scope: hireId }],
      ["admin.alert", "staff-notice-granted", { template: "admin.staff_granted_you", key: "SUPPORT", scope: hireId }],
    ]);
    expect(JSON.stringify(queued)).not.toMatch(/example\.test|video call/);
  });

  it("emails the person, and only them, what changed: also after the role is gone, and never the typed reason", async () => {
    const sent = await w.alerts();
    expect(mine(sent, HIRE)).toEqual([
      ["admin.staff_granted_you", { role: "FINANCE" }], ["admin.staff_role_changed_you", { role: "OPS" }],
      ["admin.staff_revoked_you", { role: "OPS" }], ["admin.staff_granted_you", { role: "SUPPORT" }],
    ]);
    expect(mine(sent, "bob@test.maple")).toEqual([["admin.staff_granted_you", { role: "SUPPORT" }]]);
    expect(sent.filter(toPerson).map((m) => m.to).sort()).toEqual([HIRE, HIRE, HIRE, HIRE, "bob@test.maple"].sort());
    expect(JSON.stringify(sent.filter(toPerson))).not.toContain(REASON);
  });

  it("is sent once: dispatching again sends nothing new, and the notification rows hold no address", async () => {
    const before = (await w.alerts()).length;
    expect((await w.alerts()).length).toBe(before);
    const rows = (await w.db.owner.query("SELECT recipient_kind, recipient_id, channel, template, status FROM notifications WHERE template = 'admin.staff_revoked_you'")).rows;
    expect(rows).toEqual([{ recipient_kind: "USER", recipient_id: hireId, channel: "EMAIL", template: "admin.staff_revoked_you", status: "SENT" }]);
  });

  it("someone whose account is no longer active is not written to", async () => {
    const mail = new MemoryNotifier();
    const notify: NotifyDeps = { pool: w.admin.pool, clock: w.clock, logger: memoryLogger(), piiKey: new Uint8Array(32), tokenPepper: new Uint8Array(32), sender: mail, webOrigin: "https://www.maple.test",
      render: (_who, template, _locale, _channel, vars) => ({ subject: template, body: JSON.stringify(vars) }) };
    const row = (scope: string, n: number) => ({ id: String(n), topic: "admin.alert" as const, aggregateId: scope, effectKey: `notice-test:${n}`, payload: { template: "admin.staff_revoked_you", key: "OPS", scope }, attempts: 0 });
    await w.db.owner.query("UPDATE users SET status = 'LOCKED', version = version + 1 WHERE id = $1", [hireId]);
    expect(await sendAdminAlert(notify, row(hireId, 1))).toEqual({ kind: "DONE" });
    await w.db.owner.query("UPDATE users SET status = 'ACTIVE', version = version + 1 WHERE id = $1", [hireId]);
    expect(await sendAdminAlert(notify, row("not-a-user-id", 2))).toEqual({ kind: "DONE" });
    expect(mail.sent).toEqual([]);
    expect(await sendAdminAlert(notify, row(hireId, 3))).toEqual({ kind: "DONE" });
    expect(mail.sent.map((m) => [m.to, m.subject])).toEqual([[HIRE, "admin.staff_revoked_you"]]); // not the ADMINs
  });
});

describe("telling the admins", () => {
  it("emails every ADMIN about each change", async () => {
    const sent = await w.alerts();
    for (const template of ["admin.staff_granted", "admin.staff_role_changed", "admin.staff_revoked"]) {
      expect(sent.filter((m) => m.subject === template).map((m) => m.to), template).toContain("admin@test.maple");
    }
    const revoked = sent.find((m) => m.subject === "admin.staff_revoked");
    expect(JSON.parse(revoked?.body ?? "{}")).toEqual({ key: "staff.role:OPS", scope: hireId, actor: await w.userId("admin@test.maple") });
    expect(JSON.stringify(sent.filter((m) => !toPerson(m)))).not.toContain(HIRE);
  });

  it("until a language has the text for a change, the alert goes out in the switch template's words", async () => {
    const mail = new MemoryNotifier();
    const known = new Set(["admin.switch_on", "admin.switch_off"]);
    const notify: NotifyDeps = { pool: w.admin.pool, clock: w.clock, logger: memoryLogger(), piiKey: new Uint8Array(32), tokenPepper: new Uint8Array(32), sender: mail, webOrigin: "https://www.maple.test",
      render: (_who, template, _locale, _channel, vars) => (known.has(template) ? { subject: template, body: JSON.stringify(vars) } : null) };
    const row = (payload: Record<string, unknown>, n: number) => ({ id: String(n), topic: "admin.alert" as const, aggregateId: hireId, effectKey: `fallback-test:${n}`, payload, attempts: 0 });
    await sendAdminAlert(notify, row({ template: "admin.staff_revoked", fallback: "admin.switch_off", key: "staff.role:OPS", scope: hireId, actor: "x" }, 1));
    await sendAdminAlert(notify, row({ template: "admin.staff_revoked", key: "staff.role:OPS", scope: hireId }, 2)); // no fallback, no text: nothing to send
    expect(mail.sent.map((m) => [m.to, m.subject])).toEqual([["admin@test.maple", "admin.switch_off"]]);
  });
});
