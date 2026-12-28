// SEC-013/SEC-014: passwordless sign-in, sessions, merchant access (RLS-backed).
import { createHmac, randomBytes } from "node:crypto";
import { fixedClock } from "@maple/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedProfile } from "../../db/src/seed/profiles.ts";
import { SEED } from "../../db/src/seed/seedIds.ts";
import { endSession, loadMerchantAccess, resolveSession, startSignIn, verifySignIn, type AuthCrypto, type IdentityPolicy } from "../src/identity/index.ts";
import { SIGN_UPS, SIGN_UPS_PER_VISITOR, STARTS_PER_VISITOR, TRIES_PER_VISITOR } from "../src/identity/signInLimits.ts";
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

  const bad = () => (lastCode === "000000" ? "111111" : "000000");
  const guess = (challengeId: string, code: string, visitor: string | null = null) => verifySignIn(deps, policy, { challengeId, code, kind: "MERCHANT", visitor });

  it("RT-211: after 15 wrong codes each further code gets one try, and the owner can still sign in", async () => {
    const start = () => startSignIn({ ...deps, sender }, policy, { email: "manager@chatime.test", purpose: "SIGN_IN" });
    for (let round = 0; round < 3; round++) {
      const { challengeId } = await start();
      for (let i = 0; i < 5; i++) await expect(guess(challengeId, bad())).rejects.toMatchObject({ code: "OTP_INVALID" });
    }
    const guessed = await start();
    const right = lastCode;
    await expect(guess(guessed.challengeId, bad())).rejects.toMatchObject({ code: "OTP_INVALID" });
    await expect(guess(guessed.challengeId, right)).rejects.toMatchObject({ code: "OTP_INVALID" }); // its one try is gone
    const own = await start();
    expect((await guess(own.challengeId, lastCode)).token).toBeTruthy();
  });

  it("RT-211: one visitor can't work through many accounts, neither asking for codes nor trying them", async () => {
    const ask = (i: number, visitor: string) => startSignIn({ ...deps, sender }, policy, { email: `owner${i}@example.test`, purpose: "SIGN_IN", visitor });
    for (let i = 0; i < STARTS_PER_VISITOR.max; i++) await ask(i, "203.0.113.7");
    await expect(ask(99, "203.0.113.7")).rejects.toMatchObject({ code: "RATE_LIMITED" });
    const other = await ask(99, "203.0.113.8");
    for (let i = 0; i < TRIES_PER_VISITOR.max; i++) await expect(guess(other.challengeId, "000000", "203.0.113.9")).rejects.toMatchObject({ code: "OTP_INVALID" });
    await expect(guess(other.challengeId, "000000", "203.0.113.9")).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("RT-211: codes to addresses we don't know have a limit for everyone together", async () => {
    await db.owner.query("INSERT INTO rate_limit_windows (key, window_start, hits) VALUES ($1, now(), $2) ON CONFLICT (key) DO UPDATE SET window_start = now(), hits = $2", [`${SIGN_UPS.name}:all`, SIGN_UPS.max]);
    const before = sent.length;
    const failed: unknown[] = [];
    const onSendFailed = (e: unknown) => failed.push(e);
    // The same answer as for anybody else: a refusal here would tell strangers which addresses have an account.
    expect(await startSignIn({ ...deps, sender, onSendFailed }, policy, { email: "stranger@example.test", purpose: "SIGN_UP" })).toHaveProperty("challengeId");
    await expect.poll(() => failed.length).toBe(1);
    expect(sent.length).toBe(before);
    await startSignIn({ ...deps, sender }, policy, { email: "alice@test.maple", purpose: "SIGN_UP" }); // people we know still get theirs
    expect(sent.length).toBe(before + 1);
  });

  it("RT-211: a few connections can't use up everybody's sign-ups", async () => {
    const used = async () => Number((await db.owner.query("SELECT hits FROM rate_limit_windows WHERE key = $1", [`${SIGN_UPS.name}:all`])).rows[0]?.hits ?? 0);
    await db.owner.query("DELETE FROM rate_limit_windows WHERE key = $1", [`${SIGN_UPS.name}:all`]);
    await startSignIn({ ...deps, sender }, policy, { email: "support@test.maple", purpose: "SIGN_UP" }); // has an account: takes nothing from newcomers
    expect(await used()).toBe(0);
    const join = (i: number) => startSignIn({ ...deps, sender }, policy, { email: `newcomer${i}@example.test`, purpose: "SIGN_UP", visitor: "203.0.113.50" });
    for (let i = 0; i < SIGN_UPS_PER_VISITOR.max; i++) await join(i);
    await expect.poll(used).toBe(SIGN_UPS_PER_VISITOR.max);
    await expect(join(99)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(await used()).toBe(SIGN_UPS_PER_VISITOR.max);
  });

  it("RT-211: a slow or failing email service doesn't show that the account exists", async () => {
    const failed: unknown[] = [];
    let release = (): void => undefined;
    const slow = { sendSignInCode: () => new Promise<void>((_, reject) => { release = () => reject(new Error("down")); }) };
    await startSignIn({ ...deps, sender: slow, onSendFailed: (e) => failed.push(e) }, policy, { email: "ops@test.maple", purpose: "SIGN_IN" }); // answers while the email hangs
    release();
    await expect.poll(() => failed.length).toBe(1);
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
