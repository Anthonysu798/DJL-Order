// Stamps, the $3 for ten orders, the budget they share with invitations, the daily check, and the staff page (M11 §4.5).
import {
  allowEarningAgain, checkCredits, collectFinishedOrders, CREDIT_CHECKS, findCreditProblems, getAdminGrowth, inSystemTx, payWhatIsDue, decideProposal, proposePaidOut, proposeTerms, readMyCredits, sendMerchantNotification,
} from "@maple/core";
import { MemoryNotifier } from "@maple/adapters";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { STORE } from "./credits.fixture.ts";
import { growthWorld, type GrowthWorld } from "./growth.fixture.ts";

let w: GrowthWorld;
let broken = false;
beforeAll(async () => {
  w = await growthWorld();
  await w.db.owner.query("INSERT INTO platform_roles (user_id, role, mfa_enrolled_at) VALUES ('00000000-0000-7000-8000-000000000007', 'FINANCE', now()) ON CONFLICT (user_id) DO UPDATE SET role = 'FINANCE'");
});
afterAll(async () => { await w.db.dispose(); });
beforeEach(async () => { broken = false; await w.db.owner.query("UPDATE capabilities SET enabled = true, changed_by = '00000000-0000-7000-8000-000000000005' WHERE key LIKE 'growth.%'"); await w.db.owner.query("UPDATE growth_budget_months SET limit_cents = 100000"); });
afterEach(async () => { if (!broken) { await w.check(); expect(await inSystemTx(w.h.sys.pool, findCreditProblems)).toEqual([]); } });

/** An order a day, handed over with the code. */
async function daily(userId: string, n: number, teas = 4): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) { ids.push(await w.finished(userId, { teas })); await w.days(1); }
  return ids;
}
const stamps = async (userId: string) => Object.fromEntries((await w.all<{ status: string; n: number }>("SELECT status, count(*)::int AS n FROM reward_stamps WHERE user_id = $1 GROUP BY status", [userId])).map((r) => [r.status, r.n]));

describe("stamps and the reward", () => {
  it("ten kept orders on ten days become $3.00 a week after the tenth, once, also with three workers", async () => {
    const mei = await w.person();
    await daily(mei, 10);
    expect((await readMyCredits(w.growth, mei)).stamps).toMatchObject({ needed: 10, reward_cents: 300 });
    expect(await w.balance(mei)).toEqual([0, 0]);
    w.h.clock.advance(7 * 86_400_000);
    await Promise.all([payWhatIsDue(w.growth), payWhatIsDue(w.growth), payWhatIsDue(w.growth)]);
    await w.jobs();
    expect([await w.balance(mei), await stamps(mei)]).toEqual([[300, 0], { USED: 10 }]);
    expect((await readMyCredits(w.growth, mei)).lines).toMatchObject([{ kind: "REWARD", cents: 300 }]);
  });

  it("two orders on one day, a small one, one without the code and one's own restaurant earn nothing extra", async () => {
    const mei = await w.person();
    await w.finished(mei);
    await w.finished(mei);
    await Promise.all([collectFinishedOrders(w.growth), collectFinishedOrders(w.growth)]);
    expect(await stamps(mei)).toEqual({ WAITING: 1 });
    await w.days(1);
    await w.finished(mei, { teas: 3 });
    await w.days(1);
    await w.finished(mei, { handover: "OVERRIDE" });
    await w.days(1);
    expect(Object.values(await stamps(mei)).reduce((a, b) => a + b, 0)).toBe(1);
    const cook = await w.person();
    await w.db.owner.query("INSERT INTO merchant_members (merchant_id, user_id, role, created_at) SELECT merchant_id, $1, 'STAFF', now() FROM stores WHERE id = $2", [cook, STORE]);
    await w.finished(cook);
    await w.jobs();
    expect(await stamps(cook)).toEqual({});
  });

  it("a refund before the week is over takes the stamp; one after the reward takes the reward and stops earning", async () => {
    await w.terms({ reward_orders: 2 });
    try {
      const mei = await w.person();
      const [first] = await daily(mei, 1);
      await w.refund(first ?? "", 50);
      await w.jobs();
      expect(await stamps(mei)).toEqual({ VOID: 1 });
      const [, last] = await daily(mei, 2);
      await w.days(8);
      expect(await w.balance(mei)).toEqual([300, 0]);
      await w.refund(last ?? "", 2938);
      await w.jobs();
      await w.jobs();
      expect(await w.balance(mei)).toEqual([0, 0]);
      expect((await readMyCredits(w.growth, mei)).earning_stopped).toBe(true);
      await daily(mei, 1);
      expect(await stamps(mei)).toEqual({ VOID: 2, USED: 1 });
      await allowEarningAgain(w.admin, w.ops(), mei, "checked with the restaurant");
      expect((await readMyCredits(w.growth, mei)).earning_stopped).toBe(false);
    } finally { await w.terms({ reward_orders: 10 }); }
  });

  it("a card that was started keeps its deal when the offer changes", async () => {
    await w.terms({ reward_orders: 2, reward_cents: 200 });
    const mei = await w.person();
    await daily(mei, 1);
    await w.terms({ reward_orders: 10, reward_cents: 300 });
    await daily(mei, 1);
    await w.days(8);
    expect(await w.balance(mei)).toEqual([200, 0]);
  });

  it("no money left this month: the reward waits, is paid first next month, and never if an order was refunded meanwhile", async () => {
    await w.terms({ reward_orders: 2 });
    try {
      const [mei, li] = [await w.person(), await w.person()];
      await daily(mei, 2);
      const [, second] = await daily(li, 2);
      await w.db.owner.query("INSERT INTO growth_budget_months (month, limit_cents) SELECT date_trunc('month', ($1::timestamptz + interval '8 days') AT TIME ZONE 'America/Toronto')::date, 0 ON CONFLICT (month) DO NOTHING", [w.h.clock.now()]);
      await w.db.owner.query("UPDATE growth_budget_months SET limit_cents = used_cents");
      await w.days(8);
      expect([await w.balance(mei), (await readMyCredits(w.growth, mei)).waiting_rewards_cents]).toEqual([[0, 0], 300]);
      await w.refund(second ?? "", 100);
      await w.jobs();
      expect([(await readMyCredits(w.growth, li)).waiting_rewards_cents, await stamps(li)]).toEqual([0, { COUNTED: 1, VOID: 1 }]);
      await w.days(32);
      expect([await w.balance(mei), await w.balance(li)]).toEqual([[300, 0], [0, 0]]);
    } finally { await w.terms({ reward_orders: 10 }); }
  });

  it("the month can never pay more than its limit, whatever arrives at once", async () => {
    await w.terms({ reward_orders: 2 });
    try {
      const people = [await w.person(), await w.person(), await w.person()];
      for (const p of people) await w.finished(p);
      await w.days(1);
      for (const p of people) await w.finished(p);
      await w.jobs();
      w.h.clock.advance(8 * 86_400_000);
      await w.db.owner.query("INSERT INTO growth_budget_months (month, limit_cents) SELECT date_trunc('month', $1::timestamptz AT TIME ZONE 'America/Toronto')::date, 0 ON CONFLICT (month) DO NOTHING", [w.h.clock.now()]);
      await w.db.owner.query("UPDATE growth_budget_months SET limit_cents = used_cents + 500");
      await Promise.all([payWhatIsDue(w.growth), payWhatIsDue(w.growth)]);
      const got = await Promise.all(people.map((p) => w.balance(p)));
      expect(got.map(([a]) => a).sort()).toEqual([0, 0, 300]);
    } finally { await w.terms({ reward_orders: 10 }); }
  });
});

describe("the daily check", () => {
  it("clean books change nothing", async () => {
    expect(await checkCredits(w.growth)).toMatchObject({ checked: CREDIT_CHECKS.length, changed: 0 });
    expect((await getAdminGrowth(w.admin, w.ops())).earning_on).toBe(true);
  });

  it.each([
    ["PERSON_BALANCE", "UPDATE credit_accounts SET available_cents = available_cents + 1 WHERE user_id = $1"],
    ["RESERVED_SUM", "INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at) VALUES ($1, 'RESERVE', -1, 1, 'ORDER', $1, 'x', now())"],
    ["EARNED_WITHOUT_REASON", "INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at) VALUES ($1, 'EARN', 500, 0, 'REWARD', $1, 'y', now())"],
    ["MONTH_USED", "UPDATE growth_budget_months SET used_cents = used_cents - 1 WHERE used_cents > 0 AND $1::uuid IS NOT NULL"],
    ["STORE_BALANCE", "INSERT INTO store_credit_accounts (store_id, owed_cents) SELECT id, 5 FROM stores WHERE slug = 'boba-lab-king' AND $1::uuid IS NOT NULL ON CONFLICT (store_id) DO UPDATE SET owed_cents = store_credit_accounts.owed_cents + 5"],
  ])("%s: a staff case, an email to the admins, and earning is off; spending stays on", async (check, sql) => {
    broken = true;
    const mei = await w.person({ credit: 700 });
    await w.db.owner.query("DELETE FROM outbox WHERE topic = 'admin.alert'");
    await w.db.owner.query("DELETE FROM order_exceptions WHERE type = 'CREDIT_MISMATCH'");
    const back = await snapshot();
    await w.db.owner.query(sql, [mei]);
    try {
      await checkCredits(w.growth);
      w.h.clock.advance(1_000);
      await checkCredits(w.growth); // the next day: no second case
      const page = await getAdminGrowth(w.admin, w.ops());
      expect([page.earning_on, page.spending_on]).toEqual([false, true]);
      expect((await w.all<{ c: string }>("SELECT details->>'check' AS c FROM order_exceptions WHERE type = 'CREDIT_MISMATCH'")).map((r) => r.c)).toContain(check);
      expect(await w.all("SELECT 1 FROM order_exceptions WHERE type = 'CREDIT_MISMATCH' AND details->>'check' = $1", [check])).toHaveLength(1);
      expect(await w.all("SELECT payload->>'template' AS t FROM outbox WHERE topic = 'admin.alert'")).toEqual([{ t: "admin.switch_off" }]);
      expect(await w.all("SELECT 1 FROM audit_log WHERE actor_kind = 'SYSTEM' AND target_id = 'growth.earn'")).not.toHaveLength(0);
    } finally { await back(); }
  });

  /** Puts the balances back so each kind of mistake is seen alone. */
  async function snapshot(): Promise<() => Promise<void>> {
    const tables = ["credit_accounts", "store_credit_accounts", "growth_budget_months"];
    for (const t of tables) await w.db.owner.query(`CREATE TEMP TABLE keep_${t} AS TABLE ${t}`);
    const { id } = await w.one<{ id: string }>("SELECT COALESCE(max(id), 0)::text AS id FROM credit_entries");
    return async () => {
      await w.db.owner.query("ALTER TABLE credit_entries DISABLE TRIGGER USER");
      await w.db.owner.query("DELETE FROM credit_entries WHERE id > $1", [id]);
      await w.db.owner.query("ALTER TABLE credit_entries ENABLE TRIGGER USER");
      await w.db.owner.query("UPDATE credit_accounts a SET available_cents = k.available_cents, reserved_cents = k.reserved_cents FROM keep_credit_accounts k WHERE k.user_id = a.user_id");
      await w.db.owner.query("DELETE FROM store_credit_accounts a WHERE NOT EXISTS (SELECT 1 FROM keep_store_credit_accounts k WHERE k.store_id = a.store_id)");
      await w.db.owner.query("UPDATE store_credit_accounts a SET owed_cents = k.owed_cents FROM keep_store_credit_accounts k WHERE k.store_id = a.store_id");
      await w.db.owner.query("UPDATE growth_budget_months a SET used_cents = k.used_cents FROM keep_growth_budget_months k WHERE k.month = a.month");
      for (const t of tables) await w.db.owner.query(`DROP TABLE keep_${t}`);
    };
  }
});

const offerOf = (t: Record<string, unknown>) => Object.fromEntries(Object.entries(t).filter(([k]) => k !== "since")) as unknown as Parameters<typeof proposeTerms>[2]["terms"];

describe("the staff page", () => {
  it("EC-264: an e-Transfer is written down by two people, one of them an ADMIN, with Interac's number, never more than we owe, and the owner hears about it", async () => {
    await w.db.owner.query("INSERT INTO store_credit_entries (store_id, kind, delta_cents, order_id, effect_key, created_at) SELECT $1, 'OWED', 1000, (SELECT id FROM orders LIMIT 1), 'owed-for-test', $2", [STORE, w.h.clock.now()]);
    broken = true; // that debt has no credit behind it
    const owed = await w.owed();
    const [ada, finn] = [w.ops("ADMIN", 5), w.ops("FINANCE", 7)];
    const ask = (amount: number, reference: string, who = finn, note = "Interac e-Transfer, January") => proposePaidOut(w.admin, who, STORE, { amount_cents: amount, reference, note });
    const decide = (id: string, who: typeof ada, approve = true) => decideProposal(w.admin, who, id, { approve, note: "seen in the bank" });
    await expect(ask(owed + 1, "CA1234567")).rejects.toMatchObject({ details: { reason: "TOO_MUCH" } });
    await expect(ask(owed, "CA1234567", finn, "sent by anna@djl.test")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(ask(1, "CA1234567", w.ops("SUPPORT", 6))).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    const { proposals: [p] } = await ask(400, "CA1234567");
    expect(p).toMatchObject({ kind: "PAID_OUT", amount_cents: 400, reference: "CA1234567", by_me: true });
    expect(await w.owed()).toBe(owed); // nothing yet
    const id = p?.proposal_id ?? "";
    await expect(ask(100, "CA7654321")).rejects.toMatchObject({ details: { reason: "ALREADY_WAITING" } });
    await expect(decide(id, finn)).rejects.toMatchObject({ details: { reason: "COSIGN_REQUIRED" } });
    await expect(decide(id, w.ops("FINANCE", 9))).rejects.toMatchObject({ details: { reason: "ADMIN_REQUIRED" } });
    await expect(decide(id, w.ops("OPS", 6))).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    const both = await Promise.allSettled([decide(id, ada), decide(id, ada)]);
    expect(both.map((b) => b.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await w.owed()).toBe(owed - 400);
    expect(await w.one("SELECT delta_cents::int AS d, created_by, approved_by FROM store_credit_entries WHERE kind = 'PAID_OUT'")).toEqual({ d: -400, created_by: finn.userId, approved_by: ada.userId });
    await expect(ask(100, "CA1234567")).rejects.toMatchObject({ details: { reason: "REFERENCE_USED" } });
    const mail = await w.one<{ topic: "merchant.notify"; aggregate_id: string; effect_key: string; payload: Record<string, unknown> }>("SELECT topic, aggregate_id, effect_key, payload FROM outbox WHERE effect_key = $1", [`credits.paid_out:${id}`]);
    const sender = new MemoryNotifier();
    const shown: Record<string, string>[] = [];
    await sendMerchantNotification({
      ...w.h.sys, tokenPepper: w.h.deps.tokenPepper, sender, webOrigin: "https://www.maple.test",
      render: (_who, template, _locale, _channel, vars) => { shown.push({ template, ...vars } as Record<string, string>); return { subject: template, body: "x" }; },
    }, { id: "1", topic: mail.topic, aggregateId: mail.aggregate_id, effectKey: mail.effect_key, payload: mail.payload, attempts: 1 });
    expect(shown[0]).toMatchObject({ template: "credits.paid_out", amount_cents: "400", reference: "CA1234567" });
    expect(sender.sent.map((m) => m.channel)).toEqual(["EMAIL"]);
    // A refund made our debt smaller while it waited. The money has left the bank, so it is written down as it was sent.
    const { proposals: [late] } = await ask(owed - 400, "CA9999999");
    await w.db.owner.query("INSERT INTO store_credit_entries (store_id, kind, delta_cents, order_id, effect_key, created_at) SELECT $1, 'OWED_UNDONE', -1, (SELECT id FROM orders LIMIT 1), 'undone-for-test', $2", [STORE, w.h.clock.now()]);
    expect((await decide(late?.proposal_id ?? "", ada)).proposals).toEqual([]);
    expect(await w.owed()).toBe(-1);
    await w.db.owner.query("INSERT INTO store_credit_entries (store_id, kind, delta_cents, order_id, effect_key, created_at) SELECT $1, 'OWED', 101, (SELECT id FROM orders LIMIT 1), 'owed-again-for-test', $2", [STORE, w.h.clock.now()]);
    // Somebody who left, changed jobs or joined this restaurant since they asked is not the second person, also for an ADMIN.
    const { proposals: [old] } = await ask(1, "CA5555555");
    const refused = () => expect(decide(old?.proposal_id ?? "", ada)).rejects.toMatchObject({ details: { reason: "ASKER_NOT_ALLOWED" } });
    const finnIs = (set: string) => w.db.owner.query(`UPDATE platform_roles SET ${set} WHERE user_id = $1`, [finn.userId]);
    await finnIs("revoked_at = now()"); await refused();
    await finnIs("revoked_at = NULL, role = 'SUPPORT'"); await refused();
    await finnIs("role = 'FINANCE', mfa_enrolled_at = NULL");
    await expect(decideProposal({ ...w.admin, requireMfa: true }, ada, old?.proposal_id ?? "", { approve: true, note: "x" })).rejects.toMatchObject({ details: { reason: "ASKER_NOT_ALLOWED" } });
    await finnIs("mfa_enrolled_at = now()");
    await w.db.owner.query("INSERT INTO merchant_members (merchant_id, user_id, role) SELECT merchant_id, $2, 'STAFF' FROM stores WHERE id = $1", [STORE, finn.userId]);
    await refused();
    await w.db.owner.query("DELETE FROM merchant_members WHERE user_id = $1", [finn.userId]);
    expect((await decide(old?.proposal_id ?? "", finn, false)).proposals).toEqual([]); // whoever asked may take it back
    await expect(w.db.owner.query("INSERT INTO store_credit_entries (store_id, kind, delta_cents, note, created_by, effect_key, created_at) VALUES ($1, 'PAID_OUT', -1, 'x', $2, 'alone', now())", [STORE, finn.userId])).rejects.toThrow("two_people");
  });

  it("an e-Transfer that waits for the second person isn't paid back through fees as well", async () => {
    broken = true;
    const { proposals: [p] } = await proposePaidOut(w.admin, w.ops("FINANCE", 7), STORE, { amount_cents: await w.owed(), reference: "CAWAITING1", note: "Interac e-Transfer" });
    const o = await w.placed(null);
    await w.accept(o.id);
    expect(await w.one("SELECT application_fee_cents::int AS fee FROM payments WHERE order_id = $1", [o.id])).toEqual({ fee: 113 });
    await decideProposal(w.admin, w.ops(), p?.proposal_id ?? "", { approve: false, note: "not sent after all" });
  });

  it("a new offer needs two people, on what they saw; this month's limit follows but never below what is promised", async () => {
    const [ada, finn] = [w.ops("ADMIN", 5), w.ops("FINANCE", 7)];
    const page = await getAdminGrowth(w.admin, ada);
    const { id, ...now } = page.terms;
    const terms = { ...offerOf(now), monthly_budget_cents: 5_000, review_every_referral: false };
    const ask = (who: typeof ada, expected_id = id) => proposeTerms(w.admin, who, { terms, expected_id, reason: "smaller month" });
    await expect(ask(w.ops("OPS", 6))).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await expect(ask({ ...ada, recentAuthAt: null })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    const { proposals: [p], terms: still } = await ask(finn);
    expect([p?.kind, still.review_every_referral]).toEqual(["TERMS", true]);
    await expect(ask(ada)).rejects.toMatchObject({ details: { reason: "ALREADY_WAITING" } });
    await expect(decideProposal(w.admin, finn, p?.proposal_id ?? "", { approve: true, note: "me too" })).rejects.toMatchObject({ details: { reason: "COSIGN_REQUIRED" } });
    const next = await decideProposal(w.admin, ada, p?.proposal_id ?? "", { approve: true, note: "agreed" });
    expect(next.terms).toMatchObject({ monthly_budget_cents: 5_000, review_every_referral: false });
    expect(next.month.limit_cents).toBeGreaterThanOrEqual(next.month.used_cents);
    await expect(ask(finn)).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    expect(await w.all("SELECT action FROM audit_log WHERE action LIKE 'growth.terms%' ORDER BY id")).toEqual([{ action: "growth.terms_ask" }, { action: "growth.terms_approve" }]);
  });
});
