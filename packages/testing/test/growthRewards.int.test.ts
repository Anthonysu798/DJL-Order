// Stamps, the $3 for ten orders, the budget they share with invitations, the daily check, and the staff page (M11 §4.5).
import {
  allowEarningAgain, checkCredits, collectFinishedOrders, CREDIT_CHECKS, findCreditProblems, getAdminGrowth, inSystemTx, payWhatIsDue, readMyCredits, recordStorePaidOut, setGrowthTerms,
} from "@maple/core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { STORE } from "./credits.fixture.ts";
import { growthWorld, type GrowthWorld } from "./growth.fixture.ts";

let w: GrowthWorld;
let broken = false;
beforeAll(async () => { w = await growthWorld(); });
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

describe("the staff page", () => {
  it("EC-264: what we owe a restaurant is paid by hand, once, never more than we owe, and with no name in the note", async () => {
    await w.accept((await w.placed(await w.person({ credit: 500 }))).id);
    const owed = await w.owed();
    const pay = (amount: number, key: string, note = "Interac e-Transfer, January") => recordStorePaidOut(w.admin, w.ops("FINANCE"), STORE, { amount_cents: amount, expected_owed_cents: owed, note }, key);
    await expect(pay(owed + 1, "k1")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(pay(owed, "k1", "sent by anna@djl.test")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(recordStorePaidOut(w.admin, w.ops("SUPPORT"), STORE, { amount_cents: 1, expected_owed_cents: owed, note: "no" }, "k1")).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    await Promise.all([pay(owed, "k2"), pay(owed, "k2")]);
    expect(await w.owed()).toBe(0);
    await expect(pay(owed, "k3")).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    expect(await w.all("SELECT delta_cents::int AS d, created_by IS NOT NULL AS who FROM store_credit_entries WHERE kind = 'PAID_OUT' AND note LIKE 'Interac%'")).toEqual([{ d: -owed, who: true }]);
  });

  it("a new offer: ADMIN only, on what they saw, audited; this month's limit follows but never below what is promised", async () => {
    const page = await getAdminGrowth(w.admin, w.ops());
    const { id, ...terms } = page.terms;
    const change = (role: "ADMIN" | "OPS", expected_id: string) => setGrowthTerms(w.admin, w.ops(role), { ...terms, monthly_budget_cents: 5_000, reason: "smaller month", expected_id });
    await expect(change("OPS", id)).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    const next = await change("ADMIN", id);
    expect(next.terms.monthly_budget_cents).toBe(5_000);
    expect(next.month.limit_cents).toBeGreaterThanOrEqual(next.month.used_cents);
    w.h.clock.advance(1_000);
    await expect(change("ADMIN", id)).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    await expect(setGrowthTerms(w.admin, { ...w.ops(), recentAuthAt: null }, { ...terms, reason: "again", expected_id: next.terms.id })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    expect(await w.all("SELECT reason FROM audit_log WHERE action = 'growth.terms'")).toEqual([{ reason: "smaller month" }]);
  });
});
