// Merchant team: list, invite, claim, revoke, change role, remove (specs/08 §2, §7 Team; RT-021 for merchant_invites).
import { seedProfile } from "@maple/db/seed";
import { fixedClock } from "@maple/domain";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MemberRole, MerchantActor } from "../src/access/index.ts";
import { loadMerchantAccess } from "../src/identity/index.ts";
import { changeMemberRole, inviteMember, listTeam, removeMember, revokeInvite } from "../src/team/index.ts";
import { authKit, type AuthKit } from "./fixtures/authKit.ts";
import { asActor, createTestDb, type TestDb } from "./fixtures/testDb.ts";

const seedId = (n: number): string => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const USER = { alice: seedId(1), owner: seedId(3), staff: seedId(4), manager: seedId(8) };
const BOBA = { merchant: seedId(100), store: seedId(101) };
const PHO = { merchant: seedId(2000), store: seedId(2001) };

let db: TestDb;
let pool: Pool;
let auth: AuthKit;
const clock = fixedClock("2026-12-20T15:00:00Z");
const deps = () => ({ pool, clock, crypto: auth.crypto, piiKey: new Uint8Array(32).fill(5) });
const fresh = () => clock.now(); // signed in just now (RT-032)

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  pool = db.poolAs("app_rw");
  auth = authKit({ pool, clock });
});
afterAll(async () => { await db.dispose(); });

const as = (userId: string, role: MemberRole | null): MerchantActor =>
  ({ userId, merchantIds: [BOBA.merchant], roleFor: (id) => (id === BOBA.store ? role : null) });
const owner = as(USER.owner, "OWNER");
const manager = as(USER.manager, "MANAGER");
const staff = as(USER.staff, "STAFF");

describe("listing the team", () => {
  it("MANAGER sees members with masked emails only, never the addresses", async () => {
    const team = await listTeam(deps(), manager, BOBA.store);
    expect(team.merchant_id).toBe(BOBA.merchant);
    expect(team.members.map((m) => [m.role, m.email_masked]).sort()).toEqual([
      ["MANAGER", "m•••@chatime.test"], ["OWNER", "o•••@chatime.test"], ["STAFF", "s•••@chatime.test"],
    ]);
    expect(JSON.stringify(team)).not.toMatch(/owner@|manager@|staff@/);
  });

  it("STAFF may not see the team (403); another merchant's store is 404", async () => {
    await expect(listTeam(deps(), staff, BOBA.store)).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(listTeam(deps(), manager, PHO.store)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("RT-021: team_members() returns nothing for a merchant the caller does not belong to, even with a forged context", async () => {
    const rows = await asActor(db, { kind: "merchant_user", userId: USER.manager, merchantIds: [PHO.merchant] },
      async (c) => (await c.query("SELECT * FROM team_members($1)", [PHO.merchant])).rows);
    expect(rows).toEqual([]);
  });
});

describe("invites", () => {
  it("MANAGER invites STAFF; only an OWNER invites a MANAGER or OWNER", async () => {
    const r = await inviteMember(deps(), manager, BOBA.store, { email: "New.Staff@Example.test", role: "STAFF", store_ids: [BOBA.store] }, fresh());
    expect(r.invite).toMatchObject({ email_masked: "n•••@example.test", role: "STAFF", store_ids: [BOBA.store], expires_at: "2026-12-23T15:00:00.000Z" });
    await expect(inviteMember(deps(), manager, BOBA.store, { email: "boss@example.test", role: "MANAGER", store_ids: null }, fresh()))
      .rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(inviteMember(deps(), staff, BOBA.store, { email: "x@example.test", role: "STAFF", store_ids: null }, fresh()))
      .rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(inviteMember(deps(), owner, BOBA.store, { email: "co@example.test", role: "OWNER", store_ids: [BOBA.store] }, fresh()))
      .rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(inviteMember(deps(), owner, BOBA.store, { email: "y@example.test", role: "STAFF", store_ids: [PHO.store] }, fresh()))
      .rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("same answer for an address with and without an account; nobody becomes a member before signing in", async () => {
    const known = await inviteMember(deps(), owner, BOBA.store, { email: "alice@test.maple", role: "STAFF", store_ids: null }, fresh());
    const unknown = await inviteMember(deps(), owner, BOBA.store, { email: "nobody-yet@example.test", role: "STAFF", store_ids: null }, fresh());
    expect(Object.keys(known.invite).sort()).toEqual(Object.keys(unknown.invite).sort());
    expect((await loadMerchantAccess(pool, USER.alice)).merchants).toEqual([]);
    const team = await listTeam(deps(), owner, BOBA.store);
    expect(team.invites.map((i) => i.email_masked)).toEqual(expect.arrayContaining(["a•••@test.maple", "n•••@example.test"]));
  });

  it("an existing user claims the invite at their next sign-in", async () => {
    const { actor } = await auth.signIn("alice@test.maple");
    expect(actor.roleFor(BOBA.store)).toBe("STAFF");
    const team = await listTeam(deps(), owner, BOBA.store);
    expect(team.invites.map((i) => i.email_masked)).not.toContain("a•••@test.maple");
  });

  it("a new person claims the invite when signing up, with the invited store scope", async () => {
    const { actor, created } = await auth.signIn("new.staff@example.test", { firstName: "Nia", lastName: "Staff", locale: "en-CA" });
    expect(created).toBe(true);
    expect(actor.roleFor(BOBA.store)).toBe("STAFF");
    const access = await loadMerchantAccess(pool, actor.userId);
    expect(access.user.displayName).toBe("Nia Staff");
    const team = await listTeam(deps(), owner, BOBA.store);
    expect(team.members.find((m) => m.user_id === actor.userId)).toMatchObject({ email_masked: "n•••@example.test", store_ids: [BOBA.store] });
  });

  it("a newer invite replaces the older one; expired invites (72 h) are not claimed", async () => {
    await inviteMember(deps(), owner, BOBA.store, { email: "late@example.test", role: "STAFF", store_ids: null }, fresh());
    await inviteMember(deps(), owner, BOBA.store, { email: "late@example.test", role: "MANAGER", store_ids: null }, fresh());
    const open = (await listTeam(deps(), owner, BOBA.store)).invites.filter((i) => i.email_masked === "l•••@example.test");
    expect(open.map((i) => i.role)).toEqual(["MANAGER"]);
    clock.advance(73 * 3_600_000);
    try {
      const { actor } = await auth.signIn("late@example.test", { firstName: "Lee", lastName: "Late", locale: "fr-CA" });
      expect(actor.merchantIds).toEqual([]);
    } finally {
      clock.advance(-73 * 3_600_000);
    }
  });

  it("MANAGER withdraws a STAFF invite but not a MANAGER invite; unknown invites are 404", async () => {
    const s = await inviteMember(deps(), manager, BOBA.store, { email: "withdraw@example.test", role: "STAFF", store_ids: null }, fresh());
    const m = await inviteMember(deps(), owner, BOBA.store, { email: "mgr@example.test", role: "MANAGER", store_ids: null }, fresh());
    await expect(revokeInvite(deps(), manager, BOBA.store, m.invite.id)).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    expect(await revokeInvite(deps(), manager, BOBA.store, s.invite.id)).toEqual({ revoked: true });
    await expect(revokeInvite(deps(), manager, BOBA.store, s.invite.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("RT-021: another merchant's invites are invisible and cannot be revoked", async () => {
    await db.owner.query(
      `INSERT INTO merchant_invites (id, merchant_id, email_hash, email_masked, role, invited_by, expires_at)
       VALUES ($1, $2, '\\x01', 'p•••@pho.test', 'STAFF', $3, '2027-01-01T00:00:00Z')`, [seedId(9001), PHO.merchant, USER.owner]);
    const seen = await asActor(db, { kind: "merchant_user", userId: USER.owner, merchantIds: [BOBA.merchant] },
      async (c) => (await c.query("SELECT id FROM merchant_invites WHERE merchant_id = $1", [PHO.merchant])).rows);
    expect(seen).toEqual([]);
    await expect(revokeInvite(deps(), owner, BOBA.store, seedId(9001))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("roles and removal (OWNER only, never the last owner)", () => {
  it("MANAGER may not remove or change roles", async () => {
    await expect(removeMember(deps(), manager, BOBA.store, USER.staff, fresh())).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(changeMemberRole(deps(), manager, BOBA.store, USER.staff, { role: "MANAGER", store_ids: null }, fresh()))
      .rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
  });

  it("the last OWNER cannot remove or demote themselves", async () => {
    await expect(removeMember(deps(), owner, BOBA.store, USER.owner, fresh())).rejects.toMatchObject({ code: "INVALID_TRANSITION", details: { reason: "LAST_OWNER" } });
    await expect(changeMemberRole(deps(), owner, BOBA.store, USER.owner, { role: "MANAGER", store_ids: null }, fresh()))
      .rejects.toMatchObject({ details: { reason: "LAST_OWNER" } });
  });

  it("OWNER removes STAFF: their next request has no access; members of other merchants are 404", async () => {
    expect(await removeMember(deps(), owner, BOBA.store, USER.staff, fresh())).toEqual({ removed: true });
    expect((await loadMerchantAccess(pool, USER.staff)).stores).toEqual([]);
    await expect(removeMember(deps(), owner, BOBA.store, USER.staff, fresh())).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(removeMember(deps(), owner, BOBA.store, USER.alice.replace(/1$/, "9"), fresh())).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("with a second OWNER, the first may step down", async () => {
    const promoted = await changeMemberRole(deps(), owner, BOBA.store, USER.manager, { role: "OWNER", store_ids: null }, fresh());
    expect(promoted).toMatchObject({ role: "OWNER", email_masked: "m•••@chatime.test" });
    expect(await removeMember(deps(), owner, BOBA.store, USER.owner, fresh())).toEqual({ removed: true });
    const newOwner = await auth.actorFor(USER.manager);
    await expect(removeMember(deps(), newOwner, BOBA.store, USER.manager, fresh())).rejects.toMatchObject({ details: { reason: "LAST_OWNER" } });
  });
});
