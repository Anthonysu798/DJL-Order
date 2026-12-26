// Recorded LIVE facts and invite emails (08 §2–3, 09 §2): store phone codes, the practice order, team invites (M9).
import { MemoryNotifier } from "@maple/adapters";
import {
  checkStorePhoneCode, finishPracticeOrder, inviteMember, revokeInvite, sendStorePhoneCode, sendTeamInvite, verifySignIn, dispatchOnce,
  type AuthCrypto, type IdentityPolicy, type MerchantActor, type NotifyDeps,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import { memoryLogger } from "@maple/observability";
import { createHmac } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";

const STORE = "00000000-0000-7000-8000-000000000101";
const MERCHANT = "00000000-0000-7000-8000-000000000100";
const PHO_STORE = "00000000-0000-7000-8000-000000002001";
const OWNER = "00000000-0000-7000-8000-000000000003";
const mac = (...p: string[]) => createHmac("sha256", "k").update(p.join("|")).digest();
const crypto: AuthCrypto = {
  normalizeEmail: (e) => (e.includes("@") ? e.trim().toLowerCase() : null), destinationHash: (n) => mac("d", n),
  issueOtp: (id) => ({ code: "424242", hash: mac("o", id, "424242") }), otpMatches: (c, id, h) => mac("o", id, c).equals(Buffer.from(h)),
  issueSessionToken: () => ({ token: "t", hash: mac("s", "t") }),
};
const policy: IdentityPolicy = { otpTtlMs: 600_000, otpMaxAttempts: 5, otpMaxPerHour: 5, sessionTtlMs: { CUSTOMER: 1e9, MERCHANT: 1e9, ADMIN: 1e9, DEVICE: 1e9 } };
const actor = (role: "OWNER" | "STAFF" = "OWNER"): MerchantActor => ({ userId: OWNER, merchantIds: [MERCHANT], roleFor: (id) => (id === STORE ? role : null) });

let db: TestDb;
let pool: Pool;
let sender: MemoryNotifier;
let texts: Array<{ to: string; code: string }>;
const clock = fixedClock("2026-12-21T15:00:00Z");
const piiKey = new Uint8Array(32).fill(5);
const deps = () => ({ pool, clock, crypto, policy, piiKey, phoneCodes: { sendStorePhoneCode: async (m: { to: string; code: string }) => { texts.push(m); } } });
const facts = async () => (await db.owner.query("SELECT phone_e164, phone_verified_at, practice_order_at FROM stores WHERE id = $1", [STORE])).rows[0];

beforeAll(async () => { db = await createTestDb(); await seedProfile(db.owner, "dev"); pool = db.poolAs("app_rw"); });
afterAll(async () => { await db.dispose(); });
beforeEach(() => { sender = new MemoryNotifier(); texts = []; clock.advance(25 * 3_600_000); });

describe("store phone check (08 §3 step 3)", () => {
  it("texts the saved number, counts wrong codes, then verifies once", async () => {
    await db.owner.query("UPDATE stores SET phone_verified_at = NULL, version = version + 1 WHERE id = $1", [STORE]);
    const sent = await sendStorePhoneCode(deps(), actor(), { store_id: STORE });
    expect(texts[0]?.to).toBe((await facts()).phone_e164);
    expect(sent.phone_last4).toBe(texts[0]?.to.slice(-4));
    await expect(checkStorePhoneCode(deps(), actor(), { store_id: STORE, challenge_id: sent.challenge_id, code: "000000" })).rejects.toMatchObject({ code: "OTP_INVALID", details: { reason: "WRONG_CODE" } });
    const status = await checkStorePhoneCode(deps(), actor(), { store_id: STORE, challenge_id: sent.challenge_id, code: "424242" });
    expect(status.blockers).not.toContain("PHONE");
    expect((await facts()).phone_verified_at).not.toBeNull();
    await expect(checkStorePhoneCode(deps(), actor(), { store_id: STORE, challenge_id: sent.challenge_id, code: "424242" })).rejects.toMatchObject({ details: { reason: "EXPIRED" } });
  });

  it("changing the number clears the check, and a code for the old number no longer counts", async () => {
    await db.owner.query("UPDATE stores SET phone_e164 = '+14165550111', version = version + 1 WHERE id = $1", [STORE]);
    expect((await facts()).phone_verified_at).toBeNull();
    const sent = await sendStorePhoneCode(deps(), actor(), { store_id: STORE });
    await db.owner.query("UPDATE stores SET phone_e164 = '+14165550112', version = version + 1 WHERE id = $1", [STORE]);
    await expect(checkStorePhoneCode(deps(), actor(), { store_id: STORE, challenge_id: sent.challenge_id, code: "424242" })).rejects.toMatchObject({ details: { reason: "EXPIRED" } });
  });

  it("five wrong codes burn the challenge", async () => {
    const sent = await sendStorePhoneCode(deps(), actor(), { store_id: STORE });
    for (let i = 0; i < 5; i++) await expect(checkStorePhoneCode(deps(), actor(), { store_id: STORE, challenge_id: sent.challenge_id, code: "111111" })).rejects.toThrow();
    await expect(checkStorePhoneCode(deps(), actor(), { store_id: STORE, challenge_id: sent.challenge_id, code: "424242" })).rejects.toMatchObject({ details: { reason: "EXPIRED" } });
  });

  it("a store phone code can never open a session", async () => {
    const sent = await sendStorePhoneCode(deps(), actor(), { store_id: STORE });
    await expect(verifySignIn(deps(), policy, { challengeId: sent.challenge_id, code: "424242", kind: "MERCHANT" })).rejects.toMatchObject({ code: "OTP_INVALID" });
  });

  it("caps texts per number and per person, whatever number is typed (SMS pumping)", async () => {
    for (let i = 0; i < 3; i++) await sendStorePhoneCode(deps(), actor(), { store_id: STORE });
    await expect(sendStorePhoneCode(deps(), actor(), { store_id: STORE })).rejects.toMatchObject({ code: "RATE_LIMITED" });
    for (let i = 0; i < 7; i++) {
      await db.owner.query("UPDATE stores SET phone_e164 = $2, version = version + 1 WHERE id = $1", [STORE, `+1416555020${i}`]);
      await sendStorePhoneCode(deps(), actor(), { store_id: STORE });
    }
    await db.owner.query("UPDATE stores SET phone_e164 = '+14165550209', version = version + 1 WHERE id = $1", [STORE]);
    await expect(sendStorePhoneCode(deps(), actor(), { store_id: STORE })).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(texts).toHaveLength(10);
  });

  it("is OWNER-only, and another merchant's store is 404", async () => {
    await expect(sendStorePhoneCode(deps(), actor("STAFF"), { store_id: STORE })).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(sendStorePhoneCode(deps(), actor(), { store_id: PHO_STORE })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(finishPracticeOrder(deps(), actor(), { store_id: PHO_STORE })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("practice order (08 §3 step 9)", () => {
  it("is recorded once and creates no order", async () => {
    await db.owner.query("UPDATE stores SET practice_order_at = NULL, version = version + 1 WHERE id = $1", [STORE]);
    const before = (await db.owner.query("SELECT count(*) FROM orders")).rows[0].count;
    expect((await finishPracticeOrder(deps(), actor(), { store_id: STORE })).blockers).not.toContain("TEST_ORDER");
    const at = (await facts()).practice_order_at;
    clock.advance(60_000);
    await finishPracticeOrder(deps(), actor(), { store_id: STORE });
    expect((await facts()).practice_order_at).toEqual(at);
    expect((await db.owner.query("SELECT count(*) FROM orders")).rows[0].count).toBe(before);
  });

  it("a merchant transaction cannot write reviewer facts", async () => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.actor_kind', 'merchant_user', true), set_config('app.user_id', $1, true), set_config('app.merchant_ids', $2, true)", [OWNER, MERCHANT]);
      await expect(c.query("UPDATE stores SET review_checks = '{\"PRICES\":{}}', version = version + 1 WHERE id = $1", [STORE])).rejects.toMatchObject({ code: "42501" });
    } finally { await c.query("ROLLBACK"); c.release(); }
  });
});

describe("team invite email (08 §2)", () => {
  const notify = (): NotifyDeps => ({
    pool: db.poolAs("app_system"), clock, logger: memoryLogger(), piiKey, tokenPepper: piiKey, sender, webOrigin: "https://www.maple.test",
    render: (_w, template, locale, channel, vars) => ({ subject: `${template} ${channel}`, body: `[${locale}] ${vars["store"]} ${vars["sign_in_url"]}` }),
  });
  const run = () => dispatchOnce({ pool: notify().pool, now: clock.now(), logger: memoryLogger(), handlers: { "team.invite": (row) => sendTeamInvite(notify(), row) } });
  const stored = async (id: string) => (await db.owner.query("SELECT email_enc FROM merchant_invites WHERE id = $1", [id])).rows[0].email_enc as Buffer | null;

  it("emails the invitee once in the inviter's language, then erases the address", async () => {
    await db.owner.query("UPDATE users SET locale = 'fr-CA', version = version + 1 WHERE id = $1", [OWNER]);
    const { invite } = await inviteMember(deps(), actor(), STORE, { email: "New.Cook@example.test", role: "STAFF", store_ids: null }, null);
    expect((await stored(invite.id))?.toString("utf8")).not.toContain("example.test");
    await run(); await run();
    expect(sender.sent).toEqual([expect.objectContaining({ to: "new.cook@example.test", subject: "team.invite EMAIL" })]);
    expect(sender.sent[0]?.body).toMatch(/^\[fr-CA\] .* https:\/\/www\.maple\.test\/fr\/sign-in$/);
    expect(await stored(invite.id)).toBeNull();
    const kept = JSON.stringify((await db.owner.query("SELECT * FROM notifications WHERE recipient_kind = 'INVITE'")).rows) + JSON.stringify((await db.owner.query("SELECT payload FROM outbox WHERE topic = 'team.invite'")).rows);
    expect(kept).not.toContain("example.test");
  });

  it("a withdrawn invite sends nothing", async () => {
    const { invite } = await inviteMember(deps(), actor(), STORE, { email: "gone@example.test", role: "STAFF", store_ids: null }, null);
    await revokeInvite(deps(), actor(), STORE, invite.id);
    await run();
    expect(sender.sent).toEqual([]);
    expect(await stored(invite.id)).toBeNull();
  });

  it("one address gets at most five invites a day", async () => {
    for (let i = 0; i < 7; i++) { clock.advance(1000); await inviteMember(deps(), actor(), STORE, { email: "target@example.test", role: "STAFF", store_ids: null }, null); await run(); }
    expect(sender.sent).toHaveLength(5);
  });
});
