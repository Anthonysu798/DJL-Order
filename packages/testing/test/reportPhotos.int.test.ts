// Photos in a problem report (07 UX-009, SEC-073): only whoever may see the order adds one, three at most, the same upload
// twice is one photo, staff roles read it back, and it goes after 180 days or with the account.
import {
  addReportPhoto, eraseAccounts, exportAccount, getSupportCase, listSupportCases, readReportPhoto, reportTrackedIssue, requestDeletion, sweepReportPhotos, trackingToken, type AdminActor, type AdminDeps,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, type Harness } from "./paymentsFlow.fixture.ts";

const DAY = 86_400_000;
const PICTURE = Buffer.from("a clean picture of a spilled tea");
let db: TestDb;
let h: Harness;
let deps: AdminDeps & { piiKey: Uint8Array };
let n = 3300;
let key = 0;

const as = (role: AdminActor["role"]): AdminActor => ({ userId: "00000000-0000-7000-8000-000000000007", role, requestId: "req_test", ip: "127.0.0.1", recentAuthAt: h.clock.now() });
const clean = async (b: Uint8Array) => (b.length > 0 ? b : null);
async function reported() {
  // Orders nobody answered pause the restaurant when the clock moves on.
  await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, paused_until = NULL, version = version + 1 WHERE status = 'PAUSED'");
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  const proof = { token: trackingToken(h.deps.tokenPepper, o.id, c.cartId), sessionUserId: null };
  await reportTrackedIssue(h.deps, o.id, proof, { category: "WRONG_ITEM", description: "Spilled" });
  await drain(h);
  const { id: caseId } = (await db.owner.query("SELECT id FROM support_cases WHERE order_id = $1", [o.id])).rows[0];
  const userId = (await db.owner.query("SELECT user_id FROM orders WHERE id = $1", [o.id])).rows[0].user_id as string;
  const add = (over: Partial<{ caseId: string; key: string; proof: typeof proof; bytes: Uint8Array }> = {}) =>
    addReportPhoto(h.deps, clean, over.proof ?? proof, { orderId: o.id, caseId: over.caseId ?? caseId, key: over.key ?? `photo-key-${++key}`, read: async () => over.bytes ?? PICTURE });
  return { id: o.id, caseId: caseId as string, userId, proof, add };
}
const kept = async (caseId: string) => (await db.owner.query("SELECT id, photo_enc FROM support_photos WHERE case_id = $1", [caseId])).rows as { id: string; photo_enc: Buffer }[];

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  deps = { ...h.sys, requireMfa: true, piiKey: h.deps.piiKey };
});
afterAll(async () => { await db.dispose(); });

describe("photos in a report", () => {
  it("the customer adds one, it is kept encrypted, and support reads it back", async () => {
    const r = await reported();
    await r.add();
    const [photo] = await kept(r.caseId);
    if (!photo) throw new Error("no photo");
    expect(photo.photo_enc.includes(PICTURE)).toBe(false);
    expect((await listSupportCases(deps, as("SUPPORT"), { view: "ACTIVE" })).cases.some((c) => c.id === r.caseId)).toBe(true);
    expect(JSON.stringify(await getSupportCase(deps, as("SUPPORT"), r.caseId))).toContain(photo.id);
    expect(await readReportPhoto(deps, as("SUPPORT"), r.caseId, photo.id)).toEqual(PICTURE);
    await expect(readReportPhoto(deps, as("FINANCE"), r.caseId, photo.id)).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    const copy = await exportAccount(h.deps, r.userId, h.clock.now()); // their own copy says how many, and holds no photo
    expect(copy["problem_reports"]).toMatchObject([{ photos: 1 }]);
    const other = await reported();
    await expect(readReportPhoto(deps, as("SUPPORT"), other.caseId, photo.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("the same upload twice is one photo; a fourth is refused", async () => {
    const r = await reported();
    await r.add({ key: "same-upload-key" });
    await r.add({ key: "same-upload-key" });
    expect(await kept(r.caseId)).toHaveLength(1);
    await Promise.all([r.add(), r.add()]);
    await expect(r.add()).rejects.toMatchObject({ code: "VALIDATION_FAILED", details: { reason: "TOO_MANY" } });
    expect(await kept(r.caseId)).toHaveLength(3);
  });

  it("someone else's order or report is not found, and nothing of the upload is read", async () => {
    const mine = await reported();
    const theirs = await reported();
    await expect(mine.add({ caseId: theirs.caseId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    let read = false;
    await expect(addReportPhoto(h.deps, clean, mine.proof, { orderId: theirs.id, caseId: theirs.caseId, key: "stranger-key-1", read: async () => { read = true; return PICTURE; } })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(read).toBe(false);
    await expect(mine.add({ bytes: new Uint8Array() })).rejects.toMatchObject({ details: { reason: "NOT_A_PHOTO" } });
    expect([...await kept(mine.caseId), ...await kept(theirs.caseId)]).toHaveLength(0);
  });

  it("an hour after the report no more are taken, and too many tries wait", async () => {
    const r = await reported();
    h.clock.advance(61 * 60_000);
    let read = false;
    await expect(addReportPhoto(h.deps, clean, r.proof, { orderId: r.id, caseId: r.caseId, key: "too-late-key-1", read: async () => { read = true; return PICTURE; } })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(read).toBe(false); // decoding is the costly part
    const busy = await reported();
    for (let i = 0; i < 12; i++) await busy.add({ key: "again-and-again" });
    await expect(busy.add({ key: "again-and-again" })).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("is gone with the account (EC-200), or after 180 days (10 §8)", async () => {
    const r = await reported();
    await r.add();
    await db.owner.query("UPDATE orders SET fulfillment_status = 'COMPLETED', completed_at = $2, version = version + 1 WHERE id = $1", [r.id, h.clock.now()]);
    await db.owner.query("UPDATE support_cases SET status = 'RESOLVED', version = version + 1 WHERE order_id = $1", [r.id]);
    await db.owner.query("UPDATE order_exceptions SET status = 'RESOLVED', version = version + 1 WHERE order_id = $1", [r.id]);
    await requestDeletion(h.deps, r.userId, h.clock.now());
    h.clock.advance(8 * DAY);
    await eraseAccounts(deps);
    h.clock.advance(61 * 60_000);
    await eraseAccounts(deps);
    expect(await kept(r.caseId)).toHaveLength(0);

    const old = await reported();
    await old.add();
    h.clock.advance(179 * DAY);
    await sweepReportPhotos({ pool: h.sys.pool, clock: h.clock });
    expect(await kept(old.caseId)).toHaveLength(1);
    h.clock.advance(2 * DAY);
    expect(await sweepReportPhotos({ pool: h.sys.pool, clock: h.clock })).toBeGreaterThan(0);
    expect(await kept(old.caseId)).toHaveLength(0);
  });
});
