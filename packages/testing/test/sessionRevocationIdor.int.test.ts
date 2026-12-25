// RT-033 (new; specs/14 §2 has RT-020 for ord_/chk_/crt_/str_ ids, none for sessions): session revocation IDOR.
// Attack: a signed-in person swaps another person's session id into "end this session", or tries to reach the list and
// "end all others" from a session that has not passed the console's second step. Expected: 404 with the body of an id
// that does not exist, nothing ended, nothing learned, nothing written to the audit log.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { openConsole, ORIGIN, OWNER_EMAIL, STAFF, type Console, type Session } from "./adminConsole.fixture.ts";

const SESSIONS = "/v1/admin/sessions";
let k: Console;
beforeAll(async () => { k = await openConsole(); });
afterAll(async () => { await k.dispose(); });
beforeEach(() => { k.clock.advance(61 * 60_000); }); // a new hour of sign-in codes

const liveRows = async () => (await k.db.owner.query<{ n: number }>("SELECT count(*)::int AS n FROM web_sessions WHERE revoked_at IS NULL")).rows[0]?.n;
const revokeRows = async () => (await k.db.owner.query<{ n: number }>("SELECT count(*)::int AS n FROM audit_log WHERE action LIKE 'session.%'")).rows[0]?.n;
/** The answer without its request id, which differs on every call. */
const answer = async (res: Response) => ({ status: res.status, error: ((await res.json()) as { error: unknown }).error, cookies: res.headers.getSetCookie() });

describe("RT-033 session revocation IDOR", () => {
  it("RT-033: every role gets the same 404 for another person's session id as for one that does not exist, and nothing ends", async () => {
    const attackers: { role: string; userId: string; session: Session }[] = [];
    for (const [role, who] of [["ADMIN", STAFF.admin], ["OPS", STAFF.ops], ["SUPPORT", STAFF.support], ["FINANCE", STAFF.finance]] as const) {
      attackers.push({ role, userId: who.id, session: await k.staffSignIn(who.email) });
    }
    const victims: { whose: string; userId: string; id: string }[] = [{ whose: "a restaurant owner", userId: "-", id: (await k.rowOf(await k.emailSignIn(OWNER_EMAIL))).id }];
    for (const a of attackers) victims.push({ whose: `${a.role}'s console`, userId: a.userId, id: (await k.rowOf(a.session)).id });
    for (const who of [STAFF.admin, STAFF.ops]) victims.push({ whose: `${who.email}'s dashboard`, userId: who.id, id: (await k.plant(who.id, "MERCHANT", { ua: "Dashboard", ip: "203.0.113.1" })).id });
    const [live, logged] = [await liveRows(), await revokeRows()];

    for (const a of attackers) {
      const missing = await answer(await k.call(a.session, "DELETE", `${SESSIONS}/${randomUUID()}`));
      expect(missing).toMatchObject({ status: 404, error: { code: "NOT_FOUND" }, cookies: [] });
      for (const v of victims.filter((x) => x.userId !== a.userId)) {
        expect(await answer(await k.call(a.session, "DELETE", `${SESSIONS}/${v.id}`)), `${a.role} → ${v.whose}`).toEqual(missing);
      }
    }
    expect([await liveRows(), await revokeRows()]).toEqual([live, logged]);
    for (const a of attackers) expect((await k.call(a.session, "GET", SESSIONS)).status, a.role).toBe(200); // everyone is still signed in
  });

  it("RT-033: the list and 'end all others' act on the caller only, whatever the request names", async () => {
    const attacker = await k.staffSignIn(STAFF.support.email);
    const victim = await k.staffSignIn(STAFF.admin.email, { ua: "Admin laptop", ip: "203.0.113.2" });
    const victimId = (await k.rowOf(victim)).id;
    for (const path of [`${SESSIONS}?user_id=${STAFF.admin.id}`, `${SESSIONS}?id=${victimId}`, `${SESSIONS}?all=true`]) {
      const res = await k.call(attacker, "GET", path);
      const text = await res.text();
      expect(text).not.toContain(victimId);
      expect(text).not.toMatch(/Admin laptop|203\.0\.113\.2/);
    }
    const res = await k.call(attacker, "POST", `${SESSIONS}/revoke-others?user_id=${STAFF.admin.id}`, { user_id: STAFF.admin.id, id: victimId });
    expect(res.status).toBeLessThan(500);
    expect((await k.rowOf(victim)).revoked_at).toBeNull();
    expect((await k.call(victim, "GET", SESSIONS)).status).toBe(200);
  });

  it("RT-033: somebody who only has a person's mailbox learns nothing about their sessions and ends none of them", async () => {
    const real = await k.staffSignIn(STAFF.ops.email, { ua: "Ops laptop", ip: "203.0.113.3" });
    const realId = (await k.rowOf(real)).id;
    const mailbox = await k.emailSignIn(STAFF.ops.email); // the same user id, without the second step
    const owner = await k.emailSignIn(OWNER_EMAIL);
    for (const s of [mailbox, owner]) {
      const listed = await k.call(s, "GET", SESSIONS);
      expect(listed.status).toBe(404);
      expect(await listed.text()).not.toMatch(/Ops laptop|203\.0\.113\.3/);
      expect((await k.call(s, "DELETE", `${SESSIONS}/${realId}`)).status).toBe(404);
      expect((await k.call(s, "POST", `${SESSIONS}/revoke-others`)).status).toBe(404);
    }
    expect((await k.rowOf(real)).revoked_at).toBeNull();
    expect((await k.call(real, "GET", SESSIONS)).status).toBe(200);
  });

  it("RT-033: a session that was ended cannot end the one that ended it, or anything else", async () => {
    const keeper = await k.staffSignIn(STAFF.finance.email);
    const thief = await k.staffSignIn(STAFF.finance.email);
    const [keeperId, thiefId] = [(await k.rowOf(keeper)).id, (await k.rowOf(thief)).id];
    expect((await k.call(keeper, "DELETE", `${SESSIONS}/${thiefId}`)).status).toBe(204);
    expect((await k.call(thief, "DELETE", `${SESSIONS}/${keeperId}`)).status).toBe(404);
    expect((await k.call(thief, "POST", `${SESSIONS}/revoke-others`)).status).toBe(404);
    expect((await k.call(keeper, "GET", SESSIONS)).status).toBe(200);
  });

  it("RT-033: an id that is not a UUID is refused before any lookup", async () => {
    const s = await k.staffSignIn(STAFF.support.email);
    for (const id of ["1", "me", "current", "*", "%", "ses_1", "0 OR 1=1", "00000000-0000-7000-8000-00000000000g"]) {
      const res = await k.call(s, "DELETE", `${SESSIONS}/${encodeURIComponent(id)}`);
      expect(await answer(res), id).toMatchObject({ status: 400, error: { code: "VALIDATION_FAILED" } });
    }
    expect((await k.call(s, "GET", SESSIONS)).status).toBe(200);
  });

  it("RT-033: another site cannot make the browser end sessions (no CSRF token, or a foreign origin)", async () => {
    const s = await k.staffSignIn(STAFF.admin.email);
    const other = await k.plant(STAFF.admin.id, "ADMIN");
    const send = (method: string, path: string, headers: Record<string, string>) => k.app.request(path, { method, headers: { cookie: s.cookie, ...headers } });
    for (const [method, path] of [["DELETE", `${SESSIONS}/${other.id}`], ["POST", `${SESSIONS}/revoke-others`]] as const) {
      expect((await send(method, path, { Origin: ORIGIN })).status).toBe(403);
      expect((await send(method, path, { Origin: "https://evil.example", "X-CSRF-Token": s.csrf })).status).toBe(403);
    }
    expect((await k.rowOf(other.session)).revoked_at).toBeNull();
  });
});
