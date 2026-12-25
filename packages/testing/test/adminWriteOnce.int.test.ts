// Console writes, once per Idempotency-Key (09 §12, AGENTS §5), over HTTP as in production: the same key and words get
// the first answer back and nothing is done or audited twice, other words under the key are refused, a refusal is never
// kept (so the second step can be answered and the same change sent again), and one person's key is nobody else's.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { codeOf, openConsole, REASON, type Console, type Session } from "./console.fixture.ts";

const OFF = { scope_kind: "GLOBAL", scope_value: "*", enabled: false, reason: REASON };
let w: Console;
let admin: Session;
let ops: Session;
let opsId = "";
let supportId = "";

const key = (k: string) => ({ "Idempotency-Key": k });
const reset = (s: Session, id: string, k: string, reason = REASON) => w.call(s, "POST", `/v1/admin/staff/${id}/reset`, { reason }, key(k));
const audited = (action: string) => w.count("audit_log WHERE action = $1", [action]);
const rowsFor = async (k: string) => (await w.db.owner.query<{ actor_key: string; operation: string; status: string; http_status: number | null; expires_at: Date }>(
  "SELECT actor_key, operation, status, http_status, expires_at FROM idempotency_keys WHERE key = $1 ORDER BY actor_key", [k])).rows;
const DAY = 24 * 3_600_000;

beforeAll(async () => {
  w = await openConsole();
  admin = await w.staffSignIn("admin@test.maple");
  ops = await w.staffSignIn("ops@test.maple");
  opsId = await w.userId("ops@test.maple");
  supportId = await w.userId("support@test.maple");
});
afterAll(async () => { await w.dispose(); });
beforeEach(async () => { await w.db.owner.query("DELETE FROM rate_limit_windows"); });

describe("the same key and the same words", () => {
  it("get the first answer back: nothing is done again and no second audit_log row is written", async () => {
    const first = await reset(admin, supportId, "reset-support-0001");
    expect(first.status, await first.clone().text()).toBe(200);
    expect(first.headers.get("idempotent-replayed")).toBeNull();
    expect(await audited("admin.mfa_reset")).toBe(1);
    const outbox = await w.count("outbox");

    const again = await reset(admin, supportId, "reset-support-0001");
    expect(again.status).toBe(200);
    expect(again.headers.get("idempotent-replayed")).toBe("true");
    expect(again.headers.get("cache-control")).toBe("no-store");
    expect(await again.json()).toEqual(await first.json());
    expect(await audited("admin.mfa_reset")).toBe(1);
    expect(await w.count("outbox")).toBe(outbox);
    expect(await rowsFor("reset-support-0001")).toEqual([{ actor_key: `user:${await w.userId("admin@test.maple")}`, operation: "admin.write", status: "COMPLETED", http_status: 200, expires_at: new Date(w.clock.now().getTime() + DAY) }]);
  });

  it("without the key, the same words are a second change with its own audit row", async () => {
    expect((await reset(admin, supportId, "reset-support-0002")).status).toBe(200);
    expect(await audited("admin.mfa_reset")).toBe(2);
  });

  it("sent twice at the same moment change one thing: the other is the stored answer or a 409, never a second row", async () => {
    const before = await audited("admin.mfa_reset");
    const both = await Promise.all([reset(admin, supportId, "reset-support-race"), reset(admin, supportId, "reset-support-race")]);
    const statuses = both.map((r) => r.status).sort();
    expect(statuses[0]).toBe(200);
    expect([200, 409]).toContain(statuses[1]);
    if (statuses[1] === 409) expect(await codeOf(both.find((r) => r.status === 409) as Response)).toBe("IDEMPOTENCY_CONFLICT");
    expect(await audited("admin.mfa_reset")).toBe(before + 1);
  });
});

describe("the same key with other words", () => {
  it("is refused with 409 IDEMPOTENCY_CONFLICT, on the same path and on another, and nothing is written", async () => {
    const before = [await w.count("audit_log"), await w.count("outbox")];
    const otherWords = await reset(admin, supportId, "reset-support-0001", "A different reason this time");
    expect([otherWords.status, await codeOf(otherWords)]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
    const otherPath = await reset(admin, opsId, "reset-support-0001");
    expect([otherPath.status, await codeOf(otherPath)]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
    expect([await w.count("audit_log"), await w.count("outbox")]).toEqual(before);
  });

  it("is not handed to the same person in a lesser role", async () => {
    const adminId = await w.userId("admin@test.maple");
    await w.db.owner.query("UPDATE platform_roles SET role = 'SUPPORT' WHERE user_id = $1", [adminId]);
    const res = await reset(admin, supportId, "reset-support-0001");
    await w.db.owner.query("UPDATE platform_roles SET role = 'ADMIN' WHERE user_id = $1", [adminId]);
    expect([res.status, await codeOf(res)]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
    expect(await res.text()).not.toContain("staff");
  });
});

describe("one person's key", () => {
  it("is nobody else's: a colleague with the same key runs their own change", async () => {
    ops = await w.staffSignIn("ops@test.maple"); // a second step a moment ago: turning a switch off needs one
    const res = await w.call(ops, "PUT", "/v1/admin/capabilities/orders.new", OFF, key("reset-support-0001"));
    expect(res.status, await res.clone().text()).toBe(200);
    expect(res.headers.get("idempotent-replayed")).toBeNull();
    expect((await rowsFor("reset-support-0001")).map((r) => r.actor_key).sort()).toEqual([`user:${await w.userId("admin@test.maple")}`, `user:${opsId}`].sort());
  });
});

describe("a refusal is never the answer", () => {
  it("the second step is asked for, then the same key carries the same change through, once", async () => {
    w.clock.advance(5 * 60_000 + 1_000);
    const grant = (s: Session) => w.call(s, "POST", "/v1/admin/staff", { email: "late.hire@example.test", role: "FINANCE", reason: REASON }, key("grant-late-hire-01"));
    const asked = await grant(admin);
    expect([asked.status, await codeOf(asked)]).toEqual([401, "STEP_UP_REQUIRED"]);
    expect(await rowsFor("grant-late-hire-01")).toEqual([]);
    expect(await audited("staff.grant")).toBe(0);

    admin = await w.staffSignIn("admin@test.maple"); // the second step again: a new session of the same person
    const done = await grant(admin);
    expect(done.status, await done.clone().text()).toBe(200);
    expect(await audited("staff.grant")).toBe(1);

    const replay = await grant(admin); // without the stored answer this would be 409 ALREADY_STAFF
    expect([replay.status, replay.headers.get("idempotent-replayed")]).toEqual([200, "true"]);
    expect(await replay.json()).toEqual(await done.json());
    expect(await audited("staff.grant")).toBe(1);
    expect(await w.count("outbox WHERE topic = 'admin.alert' AND effect_key LIKE 'staff-granted:%'")).toBe(1);
  });

  it("a wrong field leaves the key free for the corrected words", async () => {
    const short = await reset(admin, supportId, "reset-support-0003", "short");
    expect([short.status, await codeOf(short)]).toEqual([400, "VALIDATION_FAILED"]);
    expect(await rowsFor("reset-support-0003")).toEqual([]);
    expect((await reset(admin, supportId, "reset-support-0003")).status).toBe(200);
  });

  it("a rule that refuses (your own sign-in) leaves nothing behind either", async () => {
    const own = await reset(admin, await w.userId("admin@test.maple"), "reset-myself-0001");
    expect([own.status, await codeOf(own)]).toEqual([403, "ROLE_NOT_ALLOWED"]);
    expect(await rowsFor("reset-myself-0001")).toEqual([]);
  });
});

describe("which writes", () => {
  it("every console write needs the header, also one whose handler never asked for it; a malformed key is refused", async () => {
    const none = await w.call(admin, "DELETE", "/v1/admin/passkeys/00000000-0000-7000-8000-00000000abcd", undefined, key(""));
    expect([none.status, await codeOf(none)]).toEqual([400, "VALIDATION_FAILED"]);
    const bad = await reset(admin, supportId, "short");
    expect([bad.status, await codeOf(bad)]).toEqual([400, "VALIDATION_FAILED"]);
    expect(await rowsFor("short")).toEqual([]);
  });

  it("a stranger still sees 404 with or without a key, and leaves no row", async () => {
    const owner = await w.emailSignIn("owner@chatime.test");
    for (const headers of [key(""), key("stranger-key-0001")]) {
      const res = await w.call(owner, "POST", `/v1/admin/staff/${supportId}/reset`, { reason: REASON }, headers);
      expect([res.status, await codeOf(res)]).toEqual([404, "NOT_FOUND"]);
    }
    expect(await rowsFor("stranger-key-0001")).toEqual([]);
  });

  it("answers that are never kept run each time: ending the other sessions twice under one key keeps no row", async () => {
    for (let i = 0; i < 2; i += 1) expect((await w.call(admin, "POST", "/v1/admin/sessions/revoke-others", undefined, key("revoke-others-01"))).status).toBe(200);
    expect(await rowsFor("revoke-others-01")).toEqual([]);
    expect((await w.call(admin, "POST", "/v1/admin/sessions/revoke-others", undefined, key(""))).status).toBe(200);
  });

  it("money answers are remembered for 30 days: a fee proposal sent again is the first answer, not a second proposal", async () => {
    const body = { store_id: null, payer: "CUSTOMER", amount_cents: 99, effective_from: new Date(w.clock.now().getTime() + 30 * DAY).toISOString(), reason: REASON };
    const propose = () => w.call(admin, "POST", "/v1/admin/fee-policies/proposals", body, key("fee-proposal-0001"));
    const before = await w.count("fee_policy_proposals");
    const first = await propose();
    expect(first.status, await first.clone().text()).toBe(200);
    const again = await propose(); // without the stored answer: 409, a change is already waiting
    expect([again.status, again.headers.get("idempotent-replayed")]).toEqual([200, "true"]);
    expect(await w.count("fee_policy_proposals")).toBe(before + 1);
    expect((await rowsFor("fee-proposal-0001")).map((r) => r.expires_at)).toEqual([new Date(w.clock.now().getTime() + 30 * DAY)]);
  });
});
