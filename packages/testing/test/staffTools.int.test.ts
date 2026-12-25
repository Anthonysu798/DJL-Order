// Staff tools on real Postgres (09 §1, §5, §6, §11): fee changes need a second person and notice (ADM-011, EC-042), support
// conversations stay in their thread, a food-safety suspension names the orders to follow up (EC-165), the audit log is
// ADMIN only, live numbers count, and accounts are erased a week after the last order (EC-200) or copied for someone (EC-202).
import { MemoryNotifier } from "@maple/adapters";
import {
  actOnException, actOnPrivacyRequest, actOnStore, actOnSupportCase, createQuote, decideFeeProposal, eraseAccounts, exportAuditLog, getAdminStore, getOrderSupport, getSupportCase, listAffected, listFeePolicies, listPrivacyRequests,
  listSupportCases, openAccessRequest, openCaseItem, proposeFeePolicy, readAuditLog, readLiveNumbers, readStoreFeeNotice, readStoreMessages, replyToSupport, reportTrackedIssue, requestDeletion,
  resetStaffSignIn, sendAdminAlert, sendCustomerNotification, sendFarewell, sendMerchantNotification, sendSupportMessage, trackingToken, type AdminActor, type AdminDeps, type MerchantActor, type NotifyDeps,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { deliver, drain, guestReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

const DAY = 86_400_000;
const FINANCE = "00000000-0000-7000-8000-0000000000f1";
let db: TestDb;
let h: Harness;
let deps: AdminDeps & { env: string; piiKey: Uint8Array };
let mail: MemoryNotifier;
let n = 1200;

const as = (role: AdminActor["role"], id: string): AdminActor => ({ userId: id, role, requestId: "req_test", ip: "127.0.0.1", recentAuthAt: h.clock.now() });
const admin = () => as("ADMIN", "00000000-0000-7000-8000-000000000005");
const ops = () => as("OPS", "00000000-0000-7000-8000-000000000006");
const support = () => as("SUPPORT", "00000000-0000-7000-8000-000000000007");
const finance = () => as("FINANCE", FINANCE);
const owner: MerchantActor = { userId: "00000000-0000-7000-8000-000000000003", merchantIds: ["00000000-0000-7000-8000-000000000100"], roleFor: (id) => (id === seedIds.bobaLab ? "OWNER" : null) };
const stranger: MerchantActor = { userId: "00000000-0000-7000-8000-000000000012", merchantIds: ["00000000-0000-7000-8000-000000000200"], roleFor: () => null };
const REASON = "Checked with the pilot restaurants";
const later = (days: number) => new Date(h.clock.now().getTime() + days * DAY).toISOString();

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  await db.owner.query("INSERT INTO users (id, auth_subject, email, status) VALUES ($1, 'test|finance', 'finance@test.maple', 'ACTIVE')", [FINANCE]);
  deps = { ...h.sys, requireMfa: true, env: "ci", piiKey: h.deps.piiKey };
  mail = new MemoryNotifier();
  const notify: NotifyDeps = {
    pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), piiKey: h.deps.piiKey, tokenPepper: h.deps.tokenPepper, sender: mail, webOrigin: "https://www.maple.test",
    render: (_who, template, _locale, _channel, vars) => ({ subject: template, body: JSON.stringify(vars) }),
  };
  Object.assign(h.handlers, {
    "notify.send": (row: never) => sendCustomerNotification(notify, row), "merchant.notify": (row: never) => sendMerchantNotification(notify, row), "admin.alert": (row: never) => sendAdminAlert(notify, row),
    "account.farewell": (row: never) => sendFarewell(notify, row), "support.case": (row: never) => openCaseItem(h.sys, row),
  });
});
afterAll(async () => { await db.dispose(); });

const sent = (template: string) => mail.sent.filter((m) => m.subject === template);
async function placed() {
  const c = await guestReadyToPay(h, ++n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  const userId = (await db.owner.query("SELECT user_id FROM orders WHERE id = $1", [o.id])).rows[0].user_id as string;
  return { id: o.id, userId, email: `guest${n}@example.test`, proof: { token: trackingToken(h.deps.tokenPepper, o.id, c.cartId), sessionUserId: null }, actor: c.actor, cartId: c.cartId };
}
const refuses = (p: Promise<unknown>, reason: string) => expect(p).rejects.toMatchObject({ details: { reason } });

describe("fee changes (09 §6, ADM-011)", () => {
  const more = () => ({ store_id: null, payer: "CUSTOMER" as const, amount_cents: 150, effective_from: later(20), effective_to: null, reason: REASON });

  it("only FINANCE and ADMIN see fees; a change needs a fresh code, a second person and 14 days' notice", async () => {
    await expect(listFeePolicies(deps, ops())).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(proposeFeePolicy(deps, { ...finance(), recentAuthAt: new Date(0) }, more())).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    const page = await proposeFeePolicy(deps, admin(), more());
    const p = page.proposals[0];
    if (!p) throw new Error("no proposal");
    expect(p).toMatchObject({ needs_notice: true, notified_at: null, by_me: true, status: "PENDING" });
    expect(p.affected_stores).toBeGreaterThan(0);
    await refuses(proposeFeePolicy(deps, finance(), more()), "FEE_PENDING");
    await expect(decideFeeProposal(deps, finance(), p.id, { action: "approve", reason: REASON })).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await refuses(decideFeeProposal(deps, admin(), p.id, { action: "approve", reason: REASON }), "COSIGN_REQUIRED");
    await decideFeeProposal(deps, admin(), p.id, { action: "reject", reason: REASON });
    expect(sent("fee.change_off")).toHaveLength(0); // nobody had been told
  });

  it("EC-042: restaurants are told first; an open quote keeps its fee, a new one uses the new fee", async () => {
    const c = await guestReadyToPay(h, ++n);
    const feeOf = async (cartId: string) => (await db.owner.query("SELECT service_fee_cents::int AS fee FROM quotes WHERE cart_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1", [cartId])).rows[0].fee as number;
    expect(await feeOf(c.cartId)).toBe(100);
    const p = (await proposeFeePolicy(deps, finance(), more())).proposals.find((x) => x.status === "PENDING");
    if (!p) throw new Error("no proposal");
    await refuses(decideFeeProposal(deps, admin(), p.id, { action: "approve", reason: REASON }), "NOTICE_REQUIRED");
    expect(await readStoreFeeNotice(h.deps, owner, seedIds.bobaLab)).toEqual({ change: null });
    await decideFeeProposal(deps, admin(), p.id, { action: "notify", reason: REASON });
    await refuses(decideFeeProposal(deps, admin(), p.id, { action: "notify", reason: REASON }), "ALREADY_NOTIFIED");
    await drain(h);
    const letters = sent("fee.change_customer");
    expect(letters.some((m) => m.to === "owner@chatime.test")).toBe(true);
    expect(letters[0]?.body).toContain('"amount_cents":"150"');
    expect((await readStoreFeeNotice(h.deps, owner, seedIds.bobaLab)).change).toMatchObject({ payer: "CUSTOMER", amount_cents: 150 });
    await expect(readStoreFeeNotice(h.deps, stranger, seedIds.bobaLab)).rejects.toMatchObject({ code: "NOT_FOUND" });

    const after = await decideFeeProposal(deps, admin(), p.id, { action: "approve", reason: REASON });
    expect(after.current.filter((x) => x.store_id === null).map((x) => x.amount_cents)).toEqual([100, 150]);
    await refuses(decideFeeProposal(deps, admin(), p.id, { action: "reject", reason: REASON }), "DECIDED");

    h.clock.advance(21 * DAY);
    expect(await feeOf(c.cartId)).toBe(100); // the quote row never changes
    const fresh = await guestReadyToPay(h, ++n);
    expect(await feeOf(fresh.cartId)).toBe(150);
    expect((await listFeePolicies(deps, admin())).current.filter((x) => x.store_id === null).map((x) => x.amount_cents)).toEqual([150]);
  });

  it("a cheaper temporary fee for one store starts at once and gives way to the earlier terms", async () => {
    const free = { store_id: seedIds.bobaLab, payer: "NONE" as const, amount_cents: 0, effective_from: later(0), effective_to: later(7), reason: REASON };
    const p = (await proposeFeePolicy(deps, finance(), free)).proposals.find((x) => x.status === "PENDING");
    expect(p?.needs_notice).toBe(false);
    h.clock.advance(60_000);
    await decideFeeProposal(deps, admin(), p?.id ?? "", { action: "approve", reason: REASON });
    const rows = (await db.owner.query("SELECT payer, effective_from FROM fee_policies WHERE store_id = $1", [seedIds.bobaLab])).rows;
    expect(rows).toEqual([{ payer: "NONE", effective_from: h.clock.now() }]); // never backdated
    const c = await guestReadyToPay(h, ++n);
    expect((await db.owner.query("SELECT service_fee_cents::int AS fee FROM quotes WHERE cart_id = $1", [c.cartId])).rows[0].fee).toBe(0);
    h.clock.advance(8 * DAY);
    const back = await guestReadyToPay(h, ++n);
    expect((await db.owner.query("SELECT service_fee_cents::int AS fee FROM quotes WHERE cart_id = $1", [back.cartId])).rows[0].fee).toBe(150);
  });
});

describe("support conversations (09 §5)", () => {
  it("reply, answer, restaurant message and note each reach only their reader; closing clears the queue", async () => {
    const o = await placed();
    const other = await placed();
    await reportTrackedIssue(h.deps, o.id, o.proof, { category: "MISSING_ITEM", description: "One tea is missing" });
    await drain(h);
    await expect(listSupportCases(deps, finance(), { view: "ACTIVE" })).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    const row = (await listSupportCases(deps, support(), { view: "ACTIVE" })).cases.find((c) => c.order_id === o.id);
    if (!row) throw new Error("no case");
    expect(row).toMatchObject({ category: "MISSING_ITEM", needs_reply: true, order_running: true });
    expect(JSON.stringify(row)).not.toContain("tea");

    const key = "send-once-0001";
    await sendSupportMessage(deps, support(), row.id, { thread: "CUSTOMER", body: "Sorry! We asked the shop." }, key);
    await sendSupportMessage(deps, support(), row.id, { thread: "CUSTOMER", body: "Sorry! We asked the shop." }, key);
    h.clock.advance(1_000);
    await sendSupportMessage(deps, support(), row.id, { thread: "RESTAURANT", body: "Was a tea left out?" }, "send-once-0002");
    h.clock.advance(1_000);
    const d = await sendSupportMessage(deps, support(), row.id, { thread: "INTERNAL", body: "Second report this week" }, "send-once-0003");
    expect(d.messages.map((m) => m.thread)).toEqual(["CUSTOMER", "RESTAURANT", "INTERNAL"]);
    expect(d.customer).toMatchObject({ first_name: "Wei", orders: 1, refunds_90d: 0 });
    expect(JSON.stringify(d.customer)).not.toContain(o.email);
    await drain(h);
    expect(sent("support.reply").filter((m) => m.to === o.email)).toHaveLength(1);
    expect(sent("support.message").map((m) => m.to)).toContain("owner@chatime.test");
    expect((await db.owner.query("SELECT count(*)::int AS n FROM outbox WHERE payload::text LIKE '%asked the shop%'")).rows[0].n).toBe(0);

    const thread = await getOrderSupport(h.deps, o.id, o.proof);
    expect(JSON.stringify(thread)).toContain("asked the shop");
    expect(JSON.stringify(thread)).not.toMatch(/left out|Second report/);
    await expect(getOrderSupport(h.deps, o.id, other.proof)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(replyToSupport(h.deps, other.id, other.proof, { case_id: row.id, body: "mine now" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await readStoreMessages(h.deps, owner, o.id)).messages.map((m) => m.body)).toEqual(["Was a tea left out?"]);
    await expect(readStoreMessages(h.deps, stranger, o.id)).rejects.toMatchObject({ code: "NOT_FOUND" });

    await replyToSupport(h.deps, o.id, o.proof, { case_id: row.id, body: "Thanks, still waiting" });
    await drain(h);
    const back = await getSupportCase(deps, support(), row.id);
    expect(back).toMatchObject({ status: "OPEN", needs_reply: true });
    await expect(actOnSupportCase(deps, support(), row.id, { action: "close", expected_version: 0, reason: REASON })).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    // 09 §1: another support agent can't close it, close its queue item, or open it again to reach the customer's details.
    const colleague = as("SUPPORT", "00000000-0000-7000-8000-000000000006");
    const item = (await db.owner.query("SELECT id, version FROM order_exceptions WHERE order_id = $1 AND status <> 'RESOLVED'", [o.id])).rows[0];
    await expect(actOnSupportCase(deps, colleague, row.id, { action: "close", expected_version: back.version, reason: REASON })).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(sendSupportMessage(deps, colleague, row.id, { thread: "CUSTOMER", body: "Me too" }, "send-once-0004")).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    // Answering took the queue item as well. Even one nobody holds stays closed to others while the report behind it is taken.
    expect((await db.owner.query("SELECT assigned_to FROM order_exceptions WHERE id = $1", [item.id])).rows[0].assigned_to).toBe(support().userId);
    await db.owner.query("UPDATE order_exceptions SET assigned_to = NULL, version = version + 1 WHERE id = $1", [item.id]);
    await expect(actOnException(deps, colleague, item.id, { action: "assign", expected_version: item.version + 1 })).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(actOnException(deps, colleague, item.id, { action: "resolve", expected_version: item.version + 1, code: "CUSTOMER_CONTACTED", note: REASON })).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    const done = await actOnSupportCase(deps, support(), row.id, { action: "close", expected_version: back.version, reason: REASON });
    expect(done.status).toBe("RESOLVED");
    await expect(actOnSupportCase(deps, colleague, row.id, { action: "reopen", expected_version: done.version, reason: REASON })).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    expect((await db.owner.query("SELECT status FROM order_exceptions WHERE order_id = $1", [o.id])).rows).toEqual([{ status: "RESOLVED" }]);
    expect((await db.owner.query("SELECT exception_status FROM orders WHERE id = $1", [o.id])).rows[0].exception_status).toBe("CLEAR");

    await replyToSupport(h.deps, o.id, o.proof, { case_id: row.id, body: "It is still wrong" }); // reopens case and queue item
    await drain(h);
    expect((await getSupportCase(deps, support(), row.id)).status).toBe("OPEN");
    expect((await db.owner.query("SELECT count(*)::int AS n FROM order_exceptions WHERE order_id = $1 AND status <> 'RESOLVED'", [o.id])).rows[0].n).toBe(1);
  });

  it("a driver's safety report is never answered to, or shown to, the customer", async () => {
    const o = await placed();
    const id = crypto.randomUUID();
    await db.owner.query("INSERT INTO support_cases (id, order_id, store_id, category, channel, description) VALUES ($1, $2, $3, 'SAFETY', 'WEB', 'Felt unsafe')", [id, o.id, seedIds.bobaLab]);
    await expect(sendSupportMessage(deps, support(), id, { thread: "CUSTOMER", body: "Hello" }, "send-once-0009")).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    expect((await getOrderSupport(h.deps, o.id, o.proof)).cases).toEqual([]);
  });
});

describe("food safety, live numbers and the audit log", () => {
  it("EC-165: suspending over food safety tells the owner why and lists last week's orders", async () => {
    const o = await placed();
    const before = await getAdminStore(deps, ops(), seedIds.bobaLab);
    expect(before.stops).toEqual([]);
    const after = await actOnStore(deps, ops(), seedIds.bobaLab, { action: "suspend", expected_version: before.version, reason: REASON, cause: "FOOD_SAFETY" });
    expect(after).toMatchObject({ status: "SUSPENDED", pause_reason: "FOOD_SAFETY" });
    expect(after.stops).toMatchObject([{ opened_by: "STAFF", note: REASON, reviewed: 0, cleared: null }]);
    expect((await listAffected(deps, ops(), after.stops[0]?.id ?? "", null)).orders.map((x) => x.id)).toContain(o.id);
    await drain(h);
    expect(sent("store.suspended_food_safety").map((m) => m.to)).toContain("owner@chatime.test");
    await expect(createQuote(h.deps, o.actor, { cartId: o.cartId, body: { expected_revision: 2, fulfillment: "PICKUP" } })).rejects.toBeTruthy();
    await db.owner.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE id = $1", [seedIds.bobaLab]);
    await db.owner.query("DELETE FROM safety_incidents");
  });

  it("counts what is under way", async () => {
    await placed();
    const live = await readLiveNumbers(deps, support());
    expect(live.stages.PLACED).toBeGreaterThan(0);
    expect(live.stores.find((s) => s.id === seedIds.bobaLab)).toMatchObject({ watching: false });
    expect(live.channels.find((c) => c.channel === "WEB")?.orders).toBeGreaterThan(0);
  });

  it("only an ADMIN reads the audit log; filters take text literally and an export is recorded", async () => {
    await expect(readAuditLog(deps, ops(), {})).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    const fees = await readAuditLog(deps, admin(), { action: "fee." });
    expect(new Set(fees.rows.map((r) => r.action))).toEqual(new Set(["fee.propose", "fee.notify", "fee.approve", "fee.reject"]));
    expect(fees.rows[0]?.actor).toMatch(/@test\.maple$/);
    expect((await readAuditLog(deps, admin(), { action: "fee_" })).rows).toEqual([]);
    const csv = await exportAuditLog(deps, admin(), { action: "fee.approve" });
    expect(csv.split("\r\n")[0]).toBe("id,at,actor_kind,actor,actor_ip,action,target_kind,target_id,reason,before,after,request_id");
    await expect(exportAuditLog(deps, { ...admin(), recentAuthAt: new Date(0) }, {})).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    expect((await readAuditLog(deps, admin(), { action: "audit.export" })).rows).toHaveLength(1);
  });
});

describe("privacy requests (PRIV-004, PRIV-005)", () => {
  it("EC-202: an ADMIN opens a request, gets the copy once, and finishes it", async () => {
    const o = await placed();
    await expect(listPrivacyRequests(deps, ops())).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(openAccessRequest(deps, admin(), { email: "nobody@example.test", reason: REASON })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const r = (await openAccessRequest(deps, admin(), { email: o.email.toUpperCase(), reason: REASON })).requests.find((x) => x.kind === "ACCESS");
    if (!r) throw new Error("no request");
    expect(Date.parse(r.due_at) - Date.parse(r.created_at)).toBe(30 * DAY);
    expect(JSON.stringify(r)).not.toContain(o.email);
    const { data } = await actOnPrivacyRequest(deps, admin(), r.id, { action: "export", reason: REASON });
    expect(data).toMatchObject({ profile: { email: o.email }, orders: [{ id: o.id }] });
    await actOnPrivacyRequest(deps, admin(), r.id, { action: "complete", reason: REASON });
    await expect(actOnPrivacyRequest(deps, admin(), r.id, { action: "export", reason: REASON })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    const audit = (await db.owner.query("SELECT action, after::text FROM audit_log WHERE target_id = $1 ORDER BY id", [r.id])).rows as { action: string; after: string }[];
    expect(audit.map((a) => a.action)).toEqual(["privacy.open", "privacy.export", "privacy.complete"]);
    expect(JSON.stringify(audit)).not.toContain(o.email);
  });

  it("EC-200: deletion waits for the order and a quiet week, says goodbye, then erases", async () => {
    const o = await placed();
    await reportTrackedIssue(h.deps, o.id, o.proof, { category: "LATE", description: "Where is Wei's tea" });
    await drain(h);
    await db.owner.query("INSERT INTO support_messages (id, case_id, order_id, thread, author, body) SELECT gen_random_uuid(), id, order_id, 'INTERNAL', 'STAFF', 'Wei called from 416 555 0199' FROM support_cases WHERE order_id = $1", [o.id]);
    await db.owner.query("INSERT INTO passkeys (id, user_id, scope, credential_id, public_key, label, created_at) VALUES (gen_random_uuid(), $1, 'SIGN_IN', 'credential-to-erase', '\\x01', 'Phone', now())", [o.userId]);
    await db.owner.query("INSERT INTO waitlist_entries (id, kind, email_hash, place, province, place_key, locale, text_version, created_at) SELECT gen_random_uuid(), 'CUSTOMER', email_hash, 'Guelph', 'ON', 'guelph', 'en-CA', 't', now() FROM users WHERE id = $1", [o.userId]);
    await db.owner.query("INSERT INTO push_subscriptions (id, order_id, endpoint, p256dh, auth_secret_enc) VALUES (gen_random_uuid(), $1, 'https://fcm.googleapis.com/x', 'k', '\\x01')", [o.id]);
    await requestDeletion(h.deps, o.userId, h.clock.now()); // a running order doesn't refuse it
    const mine = async () => (await listPrivacyRequests(deps, admin())).requests.find((x) => x.kind === "DELETION");
    expect((await mine())?.waiting_for).toBe("ACTIVE_ORDER");
    const id = (await mine())?.id ?? "";
    await expect(actOnPrivacyRequest(deps, admin(), id, { action: "complete", reason: REASON })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    await db.owner.query("UPDATE orders SET fulfillment_status = 'COMPLETED', completed_at = $2, version = version + 1 WHERE id = $1", [o.id, h.clock.now()]);
    expect((await mine())?.waiting_for).toBe("RECENT_ORDER");
    h.clock.advance(8 * DAY);
    expect((await mine())?.waiting_for).toBe("UNSETTLED"); // the report is still open
    expect((await eraseAccounts(deps)).changed).toBe(0);
    await db.owner.query("UPDATE support_cases SET status = 'RESOLVED', version = version + 1 WHERE order_id = $1", [o.id]);
    await db.owner.query("UPDATE order_exceptions SET status = 'RESOLVED', version = version + 1 WHERE order_id = $1", [o.id]);

    expect((await eraseAccounts(deps)).changed).toBe(1);
    expect((await eraseAccounts(deps)).changed).toBe(0); // the goodbye goes out first
    await drain(h);
    expect(sent("account.farewell").map((m) => m.to)).toEqual([o.email]);
    h.clock.advance(61 * 60_000);
    expect(await eraseAccounts(deps)).toMatchObject({ changed: 1, failed: 0 });
    const left = (await db.owner.query("SELECT email, email_hash, display_name, status FROM users WHERE id = $1", [o.userId])).rows[0];
    expect(left).toEqual({ email: null, email_hash: null, display_name: null, status: "DELETED" });
    expect((await db.owner.query("SELECT customer_name_for_pickup AS name, total_cents::int > 0 AS kept FROM orders WHERE id = $1", [o.id])).rows[0]).toEqual({ name: "Deleted", kept: true });
    expect((await db.owner.query("SELECT description FROM support_cases WHERE order_id = $1", [o.id])).rows[0].description).toBeNull();
    expect((await db.owner.query("SELECT body FROM support_messages WHERE order_id = $1", [o.id])).rows).toEqual([{ body: "Deleted" }]); // staff notes too
    expect((await db.owner.query("SELECT 1 FROM passkeys WHERE user_id = $1", [o.userId])).rowCount).toBe(0);
    expect((await db.owner.query("SELECT 1 FROM push_subscriptions WHERE order_id = $1", [o.id])).rowCount).toBe(0); // not left to the sweep
    expect((await db.owner.query("SELECT 1 FROM waitlist_entries WHERE place_key = 'guelph'")).rowCount).toBe(0);
    expect((await mine())?.status).toBe("COMPLETED");
    expect((await db.owner.query("SELECT count(*)::int AS n FROM audit_log WHERE action = 'user.erased' AND target_id = $1", [o.userId])).rows[0].n).toBe(1);
  });

  it("a request still blocked near its due date goes to the admins once", async () => {
    const alice = "00000000-0000-7000-8000-000000000003"; // a restaurant owner
    await requestDeletion(h.deps, alice, h.clock.now());
    h.clock.advance(28 * DAY);
    await eraseAccounts(deps);
    await eraseAccounts(deps);
    await drain(h);
    expect(new Set(sent("admin.deletion_blocked").map((m) => m.to))).toEqual(new Set(["admin@test.maple"]));
    expect(sent("admin.deletion_blocked")).toHaveLength(1);
  });
});

describe("a reset of someone's sign-in", () => {
  it("is emailed to every ADMIN and to the person it was done to", async () => {
    const id = async (email: string) => (await db.owner.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email])).rows[0]?.id ?? "";
    const support = await id("support@test.maple");
    await resetStaffSignIn({ pool: h.sys.pool, clock: h.clock }, { userId: await id("admin@test.maple"), role: "ADMIN", requestId: "req_test", ip: null, recentAuthAt: h.clock.now() }, support, "Phone lost, called back");
    await drain(h);
    expect(sent("admin.mfa_reset").map((m) => m.to).sort()).toEqual(["admin@test.maple", "support@test.maple"]);
  });
});
