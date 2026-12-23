// SEC-013/SEC-014: passwordless sign-in, sessions, merchant access (RLS-backed).
import { createHmac, randomBytes } from "node:crypto";
import { fixedClock } from "@maple/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedProfile } from "../../db/src/seed/profiles.ts";
import { SEED } from "../../db/src/seed/seedIds.ts";
import { endSession, loadMerchantAccess, resolveSession, startSignIn, verifySignIn, type AuthCrypto, type IdentityPolicy } from "../src/identity/index.ts";
import { createTestDb, type TestDb } from "./fixtures/testDb.ts";

const key = randomBytes(32);
const mac = (...p: string[]) => createHmac("sha256", key).update(p.join("\u0000")).digest();
let lastCode = "";
const crypto: AuthCrypto = {
  normalizeEmail: (e) => (e.includes("@") ? e.trim().toLowerCase() : null),
  destinationHash: (n) => mac("d", n),
  issueOtp: (id) => { lastCode = String(Math.floor(Number(BigInt(`0x${randomBytes(4).toString("hex")}`) % 1_000_000n))).padStart(6, "0"); return { code: lastCode, hash: mac("o", id, lastCode) }; },
  otpMatches: (code, id, stored) => mac("o", id, code).equals(Buffer.from(stored)),
  issueSessionToken: () => { const token = randomBytes(32).toString("base64url"); return { token, hash: mac("s", token) }; },
};
const policy: IdentityPolicy = {
  otpTtlMs: 600_000, otpMaxAttempts: 5, otpMaxPerHour: 5,
  sessionTtlMs: { CUSTOMER: 2_592_000_000, MERCHANT: 43_200_000, ADMIN: 28_800_000, DEVICE: 2_592_000_000 },
};
const sent: string[] = [];
const sender = { sendSignInCode: async (m: { to: string }) => { sent.push(m.to); } };

let db: TestDb;
let deps: { pool: ReturnType<TestDb["poolAs"]>; clock: ReturnType<typeof fixedClock>; crypto: AuthCrypto };
beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  deps = { pool: db.poolAs("app_rw"), clock: fixedClock("2026-12-20T15:00:00Z"), crypto };
});
afterAll(async () => { await db.dispose(); });

describe("SEC-014 passwordless sign-in", () => {
  it("signs in the owner with an emailed code and resolves the session to their stores", async () => {
    const start = await startSignIn({ ...deps, sender }, policy, { email: " Owner@Chatime.test", purpose: "SIGN_IN" });
    expect(sent).toEqual(["owner@chatime.test"]);
    const session = await verifySignIn(deps, policy, { challengeId: start.challengeId, code: lastCode, kind: "MERCHANT" });
    const hash = mac("s", session.token).toString("hex");
    const active = await resolveSession(deps, policy, hash);
    expect(active).toMatchObject({ userId: SEED.owner, kind: "MERCHANT" });
    const access = await loadMerchantAccess(deps.pool, SEED.owner);
    expect(access.stores.map((s) => s.slug)).toEqual(["boba-lab-king"]);
    expect(access.actor.roleFor(SEED.bobaLab)).toBe("OWNER");
    await endSession(deps, hash);
    expect(await resolveSession(deps, policy, hash)).toBeNull();
  });

  it("does not reveal whether an email has an account, and never sends to unknown emails", async () => {
    sent.length = 0;
    const start = await startSignIn({ ...deps, sender }, policy, { email: "nobody@test.maple", purpose: "SIGN_IN" });
    expect(start.challengeId).toMatch(/-7/);
    expect(sent).toEqual([]);
    await expect(verifySignIn(deps, policy, { challengeId: start.challengeId, code: lastCode, kind: "MERCHANT" })).rejects.toMatchObject({ code: "OTP_INVALID" });
  });

  it("locks a challenge after 5 wrong codes, even though each failure is an error", async () => {
    const start = await startSignIn({ ...deps, sender }, policy, { email: "staff@chatime.test", purpose: "SIGN_IN" });
    const good = lastCode;
    const bad = good === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      await expect(verifySignIn(deps, policy, { challengeId: start.challengeId, code: bad, kind: "MERCHANT" })).rejects.toMatchObject({ code: "OTP_INVALID" });
    }
    await expect(verifySignIn(deps, policy, { challengeId: start.challengeId, code: good, kind: "MERCHANT" })).rejects.toMatchObject({ code: "OTP_INVALID" });
  });

  it("rate-limits codes per address (5 per hour)", async () => {
    for (let i = 0; i < 5; i++) await startSignIn({ ...deps, sender }, policy, { email: "bob@test.maple", purpose: "SIGN_IN" });
    await expect(startSignIn({ ...deps, sender }, policy, { email: "bob@test.maple", purpose: "SIGN_IN" })).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("a session token cannot read another user's session row (RLS)", async () => {
    const start = await startSignIn({ ...deps, sender }, policy, { email: "alice@test.maple", purpose: "SIGN_IN" });
    await verifySignIn(deps, policy, { challengeId: start.challengeId, code: lastCode, kind: "CUSTOMER" });
    const client = await deps.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.session_hash', $1, true)", [mac("s", "forged").toString("hex")]);
      const rows = await client.query("SELECT count(*)::int n FROM web_sessions");
      expect(rows.rows[0].n).toBe(0);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});
