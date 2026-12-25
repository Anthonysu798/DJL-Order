// Staff sessions and devices over HTTP (09 §1, SEC-013): where a member of staff is signed in, ending one session or all
// the others, the trail a sign-in leaves on the audit log, and the idle clock that a polling page must not hold back.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SoftPasskey } from "../src/index.ts";
import { openConsole, ORIGIN, OWNER_EMAIL, STAFF, type Console, type Session } from "./adminConsole.fixture.ts";

const SESSIONS = "/v1/admin/sessions";
const STORE = "00000000-0000-7000-8000-000000000101";
const MINUTE = 60_000;

let k: Console;
beforeAll(async () => { k = await openConsole(); });
afterAll(async () => { await k.dispose(); });
// A new hour: five more sign-in codes per address, no authenticator lock, and every console session of the test before is idle.
beforeEach(() => { k.clock.advance(61 * MINUTE); });

/** The wire shape of contracts/admin/sessions.ts (this package does not depend on @maple/contracts). */
interface Listed { id: string; current: boolean; kind: string; created_at: string; last_seen_at: string; expires_at: string; user_agent: string | null; ip: string | null }
const KEYS = ["created_at", "current", "expires_at", "id", "ip", "kind", "last_seen_at", "user_agent"];
const list = async (s: Session): Promise<Listed[]> => {
  const res = await k.call(s, "GET", SESSIONS);
  expect(res.status, await res.clone().text()).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const body = (await res.json()) as { sessions: Listed[] };
  expect(Object.keys(body)).toEqual(["sessions"]);
  for (const one of body.sessions) expect(Object.keys(one).sort()).toEqual(KEYS); // nothing else: no token, no hash, no user id
  return body.sessions;
};
const status = async (s: Session | null, method: string, path: string) => (await k.call(s, method, path)).status;
const ended = async (s: Session) => (await k.rowOf(s)).revoked_at !== null;

describe("SEC-013 where a member of staff is signed in", () => {
  it("SEC-013: the list holds only my own sessions that still work, newest first, with the browser and address of each", async () => {
    const laptop = await k.staffSignIn(STAFF.admin.email, { ua: "Laptop Safari", ip: "203.0.113.7" });
    k.clock.advance(MINUTE);
    const phone = await k.staffSignIn(STAFF.admin.email, { ua: "Phone Chrome", ip: "2001:db8::7" });
    const openedAt = k.clock.now().toISOString();
    await k.staffSignIn(STAFF.ops.email, { ua: "A colleague", ip: "198.51.100.1" });
    await k.plant(STAFF.admin.id, "MERCHANT", { agoMs: 60 * MINUTE, ua: "Dashboard", ip: "203.0.113.8" });
    await k.plant(STAFF.admin.id, "ADMIN", { agoMs: 40 * MINUTE, idleMs: 31 * MINUTE, ua: "Idle console" });
    await k.plant(STAFF.admin.id, "MERCHANT", { agoMs: 40 * MINUTE, ttlMs: -1, ua: "Expired" });
    const gone = await k.plant(STAFF.admin.id, "ADMIN", { ua: "Ended" });
    await k.db.owner.query("UPDATE web_sessions SET revoked_at = now() WHERE id = $1", [gone.id]);

    const sessions = await list(phone);
    expect(sessions.map((s) => [s.user_agent, s.ip, s.kind, s.current])).toEqual([
      ["Phone Chrome", "2001:db8::7", "ADMIN", true], ["Laptop Safari", "203.0.113.7", "ADMIN", false], ["Dashboard", "203.0.113.8", "MERCHANT", false],
    ]);
    const mine = sessions[0];
    expect(mine).toMatchObject({ id: (await k.rowOf(phone)).id, created_at: openedAt, last_seen_at: openedAt });
    expect(Date.parse(mine?.expires_at ?? "") - Date.parse(mine?.created_at ?? "")).toBe(8 * 60 * MINUTE);
    expect((await list(laptop)).map((s) => s.current)).toEqual([false, true, false]);
  });

  it("SEC-013: the browser name is stored without control characters and cut to 300; an address nobody vouched for is not stored", async () => {
    const raw = `Evil\u001b[31m\u007f\u0085\u00ad ${"x".repeat(400)}`;
    const s = await k.staffSignIn(STAFF.support.email, { ua: raw, headers: { "X-Forwarded-For": "6.6.6.6", "X-Real-IP": "6.6.6.6" } });
    const [mine] = await list(s);
    expect(mine?.user_agent).toBe(`Evil[31m ${"x".repeat(291)}`);
    expect(mine?.user_agent).toHaveLength(300);
    expect(mine?.ip).toBeNull();
    const odd = await k.staffSignIn(STAFF.support.email, { ua: "\u0001\u007f", ip: "999.1.1.1" });
    expect((await list(odd))[0]).toMatchObject({ current: true, user_agent: null, ip: null });
  });

  it("SEC-013: ending one of my sessions stops it at once, forgets its device and is audited", async () => {
    await k.db.owner.query("UPDATE web_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [STAFF.admin.id]); // what the test before left
    const here = await k.staffSignIn(STAFF.admin.email, { ua: "Here" });
    const other = await k.staffSignIn(STAFF.admin.email, { ua: "Other", ip: "203.0.113.50" });
    const otherId = (await k.rowOf(other)).id;
    const res = await k.call(here, "DELETE", `${SESSIONS}/${otherId}`, undefined, { ip: "203.0.113.77" });
    expect(res.status, await res.clone().text()).toBe(204);
    expect(res.headers.getSetCookie()).toEqual([]); // my own cookies stay
    expect(await status(other, "GET", SESSIONS)).toBe(404);
    expect((await list(here)).map((s) => s.user_agent)).toEqual(["Here"]);
    expect(await k.rowOf(other)).toMatchObject({ revoked_at: expect.any(Date), user_agent: null, ip: null });
    const row = { actor_kind: "ADMIN", actor_id: STAFF.admin.id, actor_ip: "203.0.113.77", action: "session.revoke", target_kind: "session", target_id: otherId, before: { kind: "ADMIN", current: false }, after: null, reason: null };
    expect(await k.audit("session.revoke", otherId)).toEqual([row]);
    expect(await status(here, "DELETE", `${SESSIONS}/${otherId}`)).toBe(404); // already ended: the same answer as an unknown id
    expect(await k.audit("session.revoke", otherId)).toHaveLength(1);
  });

  it("SEC-013: ending the session I am using clears its cookies", async () => {
    const s = await k.staffSignIn(STAFF.ops.email);
    const { id } = await k.rowOf(s);
    const res = await k.call(s, "DELETE", `${SESSIONS}/${id}`);
    expect(res.status).toBe(204);
    const cleared = res.headers.getSetCookie();
    expect(cleared).toHaveLength(2);
    for (const name of ["__Host-maple_session", "__Host-maple_csrf"]) expect(cleared.find((c) => c.startsWith(`${name}=;`))).toMatch(/Max-Age=0/);
    expect(await status(s, "GET", SESSIONS)).toBe(404);
    expect(await k.audit("session.revoke", id)).toMatchObject([{ actor_id: STAFF.ops.id, before: { kind: "ADMIN", current: true } }]);
  });

  it("SEC-013: a member of staff cannot see or end a colleague's session (404)", async () => {
    const mine = await k.staffSignIn(STAFF.admin.email);
    const theirs = await k.staffSignIn(STAFF.ops.email, { ua: "Ops laptop", ip: "198.51.100.9" });
    const theirId = (await k.rowOf(theirs)).id;
    expect((await list(mine)).map((s) => s.id)).not.toContain(theirId);
    expect(await status(mine, "DELETE", `${SESSIONS}/${theirId}`)).toBe(404);
    expect(await status(theirs, "GET", SESSIONS)).toBe(200);
    expect(await k.audit("session.revoke", theirId)).toEqual([]);
  });

  it("SEC-013: 'everywhere else' ends my other sessions and nobody else's, and says how many were still working", async () => {
    const mine = await k.staffSignIn(STAFF.ops.email);
    const second = await k.staffSignIn(STAFF.ops.email);
    const dashboard = await k.emailSignIn(STAFF.ops.email); // the same person at the restaurant dashboard
    const idle = await k.plant(STAFF.ops.id, "ADMIN", { idleMs: 31 * MINUTE });
    const colleague = await k.staffSignIn(STAFF.support.email);
    const device = "00000000-0000-7000-8000-0000000d0001"; // a counter tablet this person once set up: not their own sign-in
    await k.db.owner.query("INSERT INTO merchant_devices (id, store_id, user_id, store_tablet) VALUES ($1, $2, $3, true)", [device, STORE, STAFF.ops.id]);
    await k.db.owner.query(
      "INSERT INTO web_sessions (id, token_hash, user_id, kind, device_id, recent_auth_at, last_seen_at, expires_at) VALUES (gen_random_uuid(), sha256('tablet'), $1, 'DEVICE', $2, now(), now(), now() + interval '30 days')", [STAFF.ops.id, device]);

    const res = await k.call(mine, "POST", `${SESSIONS}/revoke-others`);
    expect(res.status, await res.clone().text()).toBe(200);
    expect(await res.json()).toEqual({ revoked: 2 });
    expect((await list(mine)).map((s) => s.current)).toEqual([true]);
    expect(await status(second, "GET", SESSIONS)).toBe(404);
    expect([await ended(dashboard), await ended(idle.session)]).toEqual([true, true]);
    expect(await status(colleague, "GET", SESSIONS)).toBe(200);
    expect((await k.db.owner.query("SELECT revoked_at FROM web_sessions WHERE device_id = $1", [device])).rows).toEqual([{ revoked_at: null }]);
    const row = { actor_kind: "ADMIN", actor_id: STAFF.ops.id, actor_ip: null, action: "session.revoke_others", target_kind: "user", target_id: STAFF.ops.id, before: null, after: { revoked: 2 }, reason: null };
    expect((await k.audit("session.revoke_others", STAFF.ops.id)).at(-1)).toEqual(row);
    expect(await (await k.call(mine, "POST", `${SESSIONS}/revoke-others`)).json()).toEqual({ revoked: 0 });
  });

  it("SEC-013: FINANCE and SUPPORT use it like everyone on staff", async () => {
    for (const who of [STAFF.finance, STAFF.support]) {
      const s = await k.staffSignIn(who.email, { ua: who.email });
      const other = await k.plant(who.id, "ADMIN", { agoMs: MINUTE, ua: "Other" });
      expect((await list(s)).map((x) => x.user_agent), who.email).toEqual([who.email, "Other"]);
      expect(await status(s, "DELETE", `${SESSIONS}/${other.id}`), who.email).toBe(204);
      expect(await (await k.call(s, "POST", `${SESSIONS}/revoke-others`)).json(), who.email).toEqual({ revoked: 0 });
    }
  });

  it("SEC-013: without a staff role, or before the second step, these routes do not exist (404)", async () => {
    const owner = await k.emailSignIn(OWNER_EMAIL);
    const emailOnly = await k.emailSignIn(STAFF.ops.email);
    for (const s of [owner, emailOnly, null]) {
      const own = s ? (await k.rowOf(s)).id : "00000000-0000-7000-8000-00000000dead";
      expect(await status(s, "GET", SESSIONS)).toBe(404);
      expect(await status(s, "DELETE", `${SESSIONS}/${own}`)).toBe(404);
      expect(await status(s, "POST", `${SESSIONS}/revoke-others`)).toBe(404);
      if (s) expect(await ended(s)).toBe(false);
    }
  });
});

describe("09 §1 the sign-in trail on the audit log", () => {
  it("opening a console session is audited with the step that passed; a step-up says so", async () => {
    const s = await k.staffSignIn(STAFF.admin.email, { ip: "203.0.113.5" });
    const { id } = await k.rowOf(s);
    const row = { actor_kind: "ADMIN", actor_id: STAFF.admin.id, actor_ip: "203.0.113.5", action: "auth.admin_session", target_kind: "session", target_id: id, before: null, after: { factor: "totp", step_up: false }, reason: null };
    expect(await k.audit("auth.admin_session", id)).toEqual([row]);
    const again = await k.totp(s, STAFF.admin.email);
    expect(await k.audit("auth.admin_session", (await k.rowOf(again)).id)).toMatchObject([{ actor_ip: null, after: { factor: "totp", step_up: true } }]);
    expect(await k.audit("admin.sign_in")).toEqual([]); // one event, one row: this is its name now
    expect(await k.audit("admin.totp_confirmed", STAFF.admin.id)).toHaveLength(1); // setting the authenticator up, once
  });

  it("a member of staff signing out is audited; a restaurant owner's sign-out, an idle session and a second try are not", async () => {
    const s = await k.staffSignIn(STAFF.support.email);
    const { id } = await k.rowOf(s);
    const out = (x: Session) => k.call(x, "POST", "/v1/auth/sign-out", undefined, { ip: "203.0.113.6" });
    expect((await out(s)).status).toBe(204);
    const row = { actor_kind: "ADMIN", actor_id: STAFF.support.id, actor_ip: "203.0.113.6", action: "auth.sign_out", target_kind: "session", target_id: id, before: { kind: "ADMIN" }, after: null, reason: null };
    expect(await k.audit("auth.sign_out", id)).toEqual([row]);
    expect(await status(s, "GET", SESSIONS)).toBe(404);
    expect((await out(s)).status).toBe(204);
    expect(await k.audit("auth.sign_out", id)).toHaveLength(1);

    const emailOnly = await k.emailSignIn(STAFF.support.email); // staff, signed in to the dashboard only
    await out(emailOnly);
    expect(await k.audit("auth.sign_out", (await k.rowOf(emailOnly)).id)).toMatchObject([{ actor_id: STAFF.support.id, before: { kind: "MERCHANT" } }]);

    const owner = await k.emailSignIn(OWNER_EMAIL);
    const idle = await k.plant(STAFF.support.id, "ADMIN", { idleMs: 31 * MINUTE });
    for (const x of [owner, idle.session]) {
      expect((await out(x)).status).toBe(204);
      expect(await ended(x)).toBe(true);
      expect(await k.audit("auth.sign_out", (await k.rowOf(x)).id)).toEqual([]);
    }
  });

  it("ADM-001: each wrong code and the lock are audited, without the code, as the system's note about the person", async () => {
    await k.staffSignIn(STAFF.ops.email);
    const stranger = await k.emailSignIn(STAFF.ops.email); // somebody who has the mailbox
    k.clock.advance(MINUTE);
    const wrong = () => (k.rightCode(STAFF.ops.email) === "000000" ? "111111" : "000000");
    const before = (await k.audit("mfa.code_wrong", STAFF.ops.id)).length;
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await k.call(stranger, "POST", "/v1/admin/mfa/verify", { code: wrong() }, { ip: "198.51.100.66" })).status);
    expect(statuses).toEqual([422, 422, 422, 422, 429, 429]);
    const misses = (await k.audit("mfa.code_wrong", STAFF.ops.id)).slice(before);
    const note = { actor_kind: "SYSTEM", actor_id: null, actor_ip: "198.51.100.66", target_kind: "user", target_id: STAFF.ops.id, before: null, reason: null };
    expect(misses).toEqual([1, 2, 3, 4, 5].map((failed) => ({ ...note, action: "mfa.code_wrong", after: { factor: "totp", failed } }))); // the sixth met the lock
    expect((await k.audit("mfa.locked", STAFF.ops.id)).at(-1)).toEqual({ ...note, action: "mfa.locked", after: { factor: "totp", minutes: 15 } });
  });

  it("ADM-001: a used-up write budget neither hides a wrong code nor stops the lock, and wrong codes use none of it", async () => {
    const mine = await k.staffSignIn(STAFF.finance.email);
    const stranger = await k.emailSignIn(STAFF.finance.email);
    k.clock.advance(2 * MINUTE);
    await k.db.owner.query(
      `INSERT INTO audit_log (occurred_at, actor_kind, actor_id, channel, action, target_kind, target_id, request_id)
       SELECT $1, 'ADMIN', $2, 'admin', 'test.filled', 'user', $2, 'req_filled' FROM generate_series(1, 60)`, [k.clock.now(), STAFF.finance.id]);
    expect(await status(mine, "POST", `${SESSIONS}/revoke-others`)).toBe(429); // the budget really is used up
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await k.call(stranger, "POST", "/v1/admin/mfa/verify", { code: "000000" })).status);
    expect(statuses).toEqual([422, 422, 422, 422, 429]);
    expect((await k.db.owner.query("SELECT locked_until > $2 AS locked FROM admin_totp WHERE user_id = $1", [STAFF.finance.id, k.clock.now()])).rows).toEqual([{ locked: true }]);
    expect(await k.audit("mfa.code_wrong", STAFF.finance.id)).toHaveLength(5);
    expect(await k.audit("mfa.locked", STAFF.finance.id)).toHaveLength(1);
    k.clock.advance(MINUTE + 1);
    expect(await status(mine, "POST", `${SESSIONS}/revoke-others`)).toBe(200); // six notes in the last minute, none counted as theirs
  });

  it("ADM-001: a passkey check that fails is noted too, at most 20 times in 15 minutes, and never as the person's own write", async () => {
    const mine = await k.staffSignIn(STAFF.admin.email);
    const key = new SoftPasskey();
    const options = async (s: Session, path: string) => ((await (await k.call(s, "POST", path)).json()) as { options: Record<string, unknown> }).options;
    const added = await k.call(mine, "POST", "/v1/admin/mfa/passkeys", { label: "Laptop", credential: key.create(await options(mine, "/v1/admin/mfa/passkeys/options"), { origin: ORIGIN }) });
    expect(added.status, await added.clone().text()).toBe(204);
    const credential = key.get(await options(mine, "/v1/admin/mfa/passkeys/check-options"), { origin: ORIGIN });
    const check = (s: Session, body: unknown) => k.call(s, "POST", "/v1/admin/mfa/passkeys/check", { credential: body });
    const passed = await check(mine, credential);
    expect(passed.status, await passed.clone().text()).toBe(204);
    const fresh = (await k.rowOf({ cookie: passed.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "), csrf: "" })).id;
    expect(await k.audit("auth.admin_session", fresh)).toMatchObject([{ actor_id: STAFF.admin.id, after: { factor: "passkey", step_up: true } }]);

    const stranger = await k.emailSignIn(STAFF.admin.email);
    const before = (await k.audit("mfa.code_wrong", STAFF.admin.id)).length;
    expect((await check(stranger, credential)).status).toBe(422); // the same answer replayed
    // The gate lets ten second-step tries a minute through (09 §1), so the 24 come in three lots with the windows emptied
    // between them, as a minute passing would; the cap of 20 notes in 15 minutes is what is under test here.
    for (let lot = 0; lot < 3; lot++) {
      await k.db.owner.query("DELETE FROM rate_limit_windows WHERE key LIKE 'admin.mfa%'");
      for (let i = 0; i < 8; i++) expect((await check(stranger, new SoftPasskey().get({ challenge: "AAAA" }, { origin: ORIGIN }))).status).toBe(422);
    }
    const notes = (await k.audit("mfa.code_wrong", STAFF.admin.id)).slice(before);
    expect(notes).toHaveLength(20);
    expect(new Set(notes.map((r) => JSON.stringify([r.actor_kind, r.actor_id, r.after])))).toEqual(new Set([JSON.stringify(["SYSTEM", null, { factor: "passkey" }])]));
    expect(await ended(stranger)).toBe(false);
  });
});

describe("09 §1 the idle clock", () => {
  const background = { headers: { "X-Maple-Background": "1" } };

  it("a console session polled only in the background for 31 minutes is gone; one that is used stays", async () => {
    const s = await k.staffSignIn(STAFF.finance.email);
    const opened = (await k.rowOf(s)).last_seen_at;
    const poll = (x: Session) => k.call(x, "GET", SESSIONS, undefined, background);
    for (let minute = 1; minute <= 30; minute++) {
      k.clock.advance(MINUTE);
      expect((await poll(s)).status, `minute ${minute}`).toBe(200);
    }
    expect((await k.rowOf(s)).last_seen_at).toEqual(opened);
    k.clock.advance(MINUTE);
    expect((await poll(s)).status).toBe(404);
    expect(await status(s, "GET", SESSIONS)).toBe(404); // and coming back to the page does not revive it

    const used = await k.staffSignIn(STAFF.finance.email);
    for (let i = 0; i < 3; i++) {
      k.clock.advance(29 * MINUTE);
      expect(await status(used, "GET", SESSIONS)).toBe(200);
    }
    k.clock.advance(20 * MINUTE);
    expect((await poll(used)).status).toBe(200);
    k.clock.advance(11 * MINUTE); // 31 minutes since anyone touched it, whatever the page asked in between
    expect(await status(used, "GET", SESSIONS)).toBe(404);
  });

  it("the header changes nothing for a restaurant's or a customer's session, which keeps sliding", async () => {
    const owner = await k.emailSignIn(OWNER_EMAIL);
    k.clock.advance(5 * MINUTE);
    await k.call(owner, "GET", "/v1/admin/me", undefined, background);
    expect((await k.rowOf(owner)).last_seen_at).toEqual(k.clock.now());
  });

  it("a browser on the console's origin may send the header", async () => {
    const res = await k.app.request(SESSIONS, { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "x-maple-background" } });
    expect(res.headers.get("access-control-allow-headers")?.toLowerCase().split(",")).toContain("x-maple-background");
  });
});

describe("09 §1 when the session in use ends", () => {
  const CURRENT = `${SESSIONS}/current`;
  const background = { headers: { "X-Maple-Background": "1" } };
  interface Ends { now: string; idle_ends_at: string | null; ends_at: string }
  const ends = async (s: Session, device = {}): Promise<Ends> => {
    const res = await k.call(s, "GET", CURRENT, undefined, device);
    expect(res.status, await res.clone().text()).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    return (await res.json()) as Ends;
  };
  const at = (ms: number) => new Date(ms).toISOString();

  it("says the server's time, the idle end 30 minutes after the last activity and the end 8 hours after sign-in, and nothing else", async () => {
    const s = await k.staffSignIn(STAFF.support.email);
    const opened = k.clock.now().getTime();
    k.clock.advance(10 * MINUTE);
    const seen = await ends(s, background);
    expect(seen).toEqual({ now: at(opened + 10 * MINUTE), idle_ends_at: at(opened + 30 * MINUTE), ends_at: at(opened + 8 * 60 * MINUTE) });
    expect(Object.keys(seen).sort()).toEqual(["ends_at", "idle_ends_at", "now"]);
  });

  it("looking in the background moves nothing; asking unmarked ('Stay signed in') moves the idle end and never the 8 hours", async () => {
    const s = await k.staffSignIn(STAFF.ops.email);
    const opened = k.clock.now().getTime();
    for (let minute = 5; minute <= 25; minute += 5) {
      k.clock.advance(5 * MINUTE);
      expect((await ends(s, background)).idle_ends_at, `minute ${minute}`).toBe(at(opened + 30 * MINUTE));
    }
    expect((await k.rowOf(s)).last_seen_at).toEqual(new Date(opened));
    k.clock.advance(3 * MINUTE); // two minutes are left
    const stayed = await ends(s);
    expect(stayed).toEqual({ now: at(opened + 28 * MINUTE), idle_ends_at: at(opened + 58 * MINUTE), ends_at: at(opened + 8 * 60 * MINUTE) });
    k.clock.advance(29 * MINUTE);
    expect((await ends(s, background)).idle_ends_at).toBe(at(opened + 58 * MINUTE)); // still there, and still not moved by looking
  });

  it("near the 8 hours the idle end can lie after the end: the earlier one counts, and staying cannot move it", async () => {
    const { session } = await k.plant(STAFF.admin.id, "ADMIN", { agoMs: 7 * 60 * MINUTE + 50 * MINUTE, idleMs: 2 * MINUTE, ttlMs: 10 * MINUTE });
    const now = k.clock.now().getTime();
    expect(await ends(session)).toEqual({ now: at(now), idle_ends_at: at(now + 30 * MINUTE), ends_at: at(now + 10 * MINUTE) });
    k.clock.advance(10 * MINUTE);
    expect(await status(session, "GET", CURRENT)).toBe(404);
  });

  it("a session that went idle, a stranger, a restaurant owner and staff before the second step find nothing (404)", async () => {
    const s = await k.staffSignIn(STAFF.finance.email);
    k.clock.advance(31 * MINUTE);
    expect((await k.call(s, "GET", CURRENT, undefined, background)).status).toBe(404);
    expect(await status(s, "GET", CURRENT)).toBe(404);
    for (const who of [null, await k.emailSignIn(OWNER_EMAIL), await k.emailSignIn(STAFF.ops.email)]) expect(await status(who, "GET", CURRENT)).toBe(404);
  });
});
