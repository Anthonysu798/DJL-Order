// What becomes of a console write's Idempotency-Key when the request ends badly (09 §12, AGENTS §5: an unknown outcome is
// never blindly repeated), and what the key's row may hold: never a person's name or email.
import { ADMIN_WRITE_HOLD_MS, allowRoles, sweepIdempotencyKeys, type AdminActor } from "@maple/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { codeOf, openConsole, REASON, reasonOf, type Console, type Session } from "./console.fixture.ts";

const DAY = 24 * 3_600_000;
let w: Console;
let admin: Session;
const key = (k: string) => ({ "Idempotency-Key": k });
const rowOf = async (k: string) => (await w.db.owner.query<{ status: string; http_status: number | null; response: unknown }>("SELECT status, http_status, response FROM idempotency_keys WHERE key = $1", [k])).rows;
const HELD = [{ status: "IN_PROGRESS", http_status: null, response: null }];

beforeAll(async () => {
  w = await openConsole();
  admin = await w.staffSignIn("admin@test.maple");
});
afterAll(async () => { await w.dispose(); });
beforeEach(async () => { await w.db.owner.query("DELETE FROM rate_limit_windows"); });

/** The database commits the next audited change, and the answer to COMMIT never arrives: "try again" (EC-223) for work that was done. */
function loseNextCommit(): () => void {
  const { pool } = w.admin;
  const connect = pool.connect.bind(pool) as (...args: unknown[]) => unknown;
  const restore = () => { delete (pool as { connect?: unknown }).connect; };
  (pool as { connect: unknown }).connect = (...args: unknown[]) => args.length > 0 ? connect(...args) : (connect() as Promise<{ query: (...q: unknown[]) => Promise<unknown>; release: () => void }>).then((client) => {
    let audited = false;
    return {
      release: () => client.release(),
      query: async (...q: unknown[]) => {
        const done = await client.query(...q);
        if (String(q[0]).includes("INSERT INTO audit_log")) audited = true;
        if (q[0] === "COMMIT" && audited) { restore(); throw new Error("Connection terminated unexpectedly"); }
        return done;
      },
    };
  });
  return restore;
}

describe("a server error after the change was committed", () => {
  it("keeps the key: the same request is refused while the claim stands, and afterwards money is still not moved twice", async () => {
    const body = { store_id: null, payer: "CUSTOMER", amount_cents: 99, effective_from: new Date(w.clock.now().getTime() + 30 * DAY).toISOString(), reason: REASON };
    const propose = () => w.call(admin, "POST", "/v1/admin/fee-policies/proposals", body, key("fee-lost-commit-1"));
    const written = async () => [await w.count("fee_policy_proposals"), await w.count("audit_log WHERE action = 'fee.propose'")];

    const restore = loseNextCommit();
    const lost = await propose();
    restore();
    expect([lost.status, await codeOf(lost)]).toEqual([503, "RETRYABLE"]);
    expect(await written()).toEqual([1, 1]); // done, though the answer said it was not
    expect(await rowOf("fee-lost-commit-1")).toEqual(HELD);

    const soon = await propose();
    expect([soon.status, await codeOf(soon), await reasonOf(soon)]).toEqual([409, "IDEMPOTENCY_CONFLICT", "IN_PROGRESS"]);
    expect(await written()).toEqual([1, 1]);

    w.clock.advance(ADMIN_WRITE_HOLD_MS);
    const later = await propose(); // runs again, and core finds the change that is waiting
    expect([later.status, await reasonOf(later)]).toEqual([409, "FEE_PENDING"]);
    expect(await written()).toEqual([1, 1]);
  });
});

describe("what a handler throws", () => {
  it("a refusal gives the key back; a server error, or a database out of reach, keeps it", async () => {
    let ran = 0;
    const fail = (e: Error) => () => { ran += 1; throw e; };
    const support: AdminActor = { userId: "", role: "SUPPORT", requestId: "req_test", ip: null, recentAuthAt: null };
    const app = w.appWith({}, (a) => {
      a.post("/v1/admin/test/refused", () => { ran += 1; allowRoles(support, ["ADMIN"]); throw new Error("allowed"); });
      a.post("/v1/admin/test/broken", fail(new Error("boom")));
      a.post("/v1/admin/test/database", fail(Object.assign(new Error("connect"), { code: "ECONNREFUSED" }))); // EC-223: 503 RETRYABLE
      a.post("/v1/admin/test/text", (c) => { ran += 1; return c.text("done"); });
    });
    const send = (what: string) => w.call(admin, "POST", `/v1/admin/test/${what}`, { a: 1 }, key(`throws-${what}-1`), app);

    expect([(await send("refused")).status, await rowOf("throws-refused-1")]).toEqual([403, []]);
    expect(await codeOf(await send("refused"))).toBe("ROLE_NOT_ALLOWED"); // it ran again
    expect(ran).toBe(2);
    for (const [what, status] of [["broken", 500], ["database", 503], ["text", 200]] as const) { // an answer that can't be kept is no reason to do it twice
      ran = 0;
      expect((await send(what)).status, what).toBe(status);
      expect(await rowOf(`throws-${what}-1`), what).toEqual(HELD);
      expect((await send(what)).status, what).toBe(409);
      expect(ran, what).toBe(1);
    }
  });
});

describe("what is stored", () => {
  it("answers that name people keep their status only, and a repeat reads the list as it is now without a second change", async () => {
    admin = await w.staffSignIn("admin@test.maple");
    const area = ((await (await w.call(admin, "GET", "/v1/admin/areas")).json()) as { areas: { province: string; version: number }[] }).areas.find((a) => a.province === "ON");
    const growth = (await (await w.call(admin, "GET", "/v1/admin/growth")).json()) as { terms: { id: string; since: string } };
    const { id } = growth.terms;
    const terms = { ...growth.terms, id: undefined, since: undefined }; // left out of the JSON: the body takes the numbers only
    const writes = [
      ["POST", "/v1/admin/staff", { email: "new.colleague@example.test", role: "SUPPORT", reason: REASON }, "new.colleague|n•••@example.test"],
      ["PUT", "/v1/admin/areas/ON", { status: "CLOSED", reason: REASON, expected_version: area?.version }, "admin@test.maple"],
      ["PUT", "/v1/admin/growth/terms", { terms, expected_id: id, reason: REASON }, REASON],
      ["POST", "/v1/admin/privacy-requests", { email: "owner@chatime.test", reason: REASON }, "o•••@chatime.test"],
    ] as const;
    for (const [i, [method, path, body, names]] of writes.entries()) {
      const send = () => w.call(admin, method, path, body, key(`names-people-${i}`));
      const first = await send();
      expect(first.status, `${path} ${await first.clone().text()}`).toBe(200);
      expect(await first.clone().text(), path).toMatch(new RegExp(names)); // the person at the console does see it
      expect(await rowOf(`names-people-${i}`), path).toEqual([{ status: "COMPLETED", http_status: 200, response: null }]);
      const audited = await w.count("audit_log");
      const again = await send();
      expect([again.status, again.headers.get("idempotent-replayed")], path).toEqual([200, "true"]);
      expect(await again.json(), path).toEqual(await first.json());
      expect(await w.count("audit_log"), path).toBe(audited);
    }
  });

  it("an answer without people is stored as it was given, and no row holds an address", async () => {
    const off = await w.call(admin, "PUT", "/v1/admin/capabilities/orders.new", { scope_kind: "GLOBAL", scope_value: "*", enabled: false, reason: REASON }, key("switch-stored-01"));
    expect(off.status, await off.clone().text()).toBe(200);
    expect((await rowOf("switch-stored-01"))[0]?.response).toEqual(await off.json());
    expect(await w.count("idempotency_keys WHERE response::text LIKE '%@%'")).toBe(0);
  });
});

describe("the worker's cleanup of keys (01 §3)", () => {
  it("deletes a key a day after it ran out, and leaves one that still answers", async () => {
    await w.db.owner.query("DELETE FROM idempotency_keys");
    const now = w.clock.now().getTime();
    const add = (k: string, expiresAt: number) => w.db.owner.query(
      "INSERT INTO idempotency_keys (actor_key, operation, key, request_hash, status, expires_at) VALUES ('user:x', 'admin.write', $1, '\\x00', 'IN_PROGRESS', $2)", [k, new Date(expiresAt)]);
    await add("ran-out-long-ago", now - DAY - 1_000);
    await add("ran-out-just-now", now - 1_000);
    await add("still-answers-01", now + DAY);
    expect(await sweepIdempotencyKeys(w.admin)).toBe(1);
    expect((await w.db.owner.query("SELECT key FROM idempotency_keys ORDER BY key")).rows.map((r: { key: string }) => r.key)).toEqual(["ran-out-just-now", "still-answers-01"]);
  });
});
