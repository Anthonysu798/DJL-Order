// The assistant's monthly token budget on real Postgres (09 §9): questions and suggestions are counted together, every
// ADMIN is told once in the month at 80%, and at 100% the scheduled job stops asking and says so.
import type { OpsAssistant } from "@maple/adapters";
import { AssistantError } from "@maple/adapters";
import { askAssistant, readAssistantBudget, suggestForExceptions, type AssistantDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { actorAt, clearAssistant, jobDeps, placedOrder, raise, runsFor, scripted, setAssistantSwitch } from "./assistantOps.fixture.ts";
import { harness, type Harness } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let h: Harness;
let orderId: string;
let cost = { inputTokens: 10, outputTokens: 5 };
let fail: AssistantError | null = null;
const chat: OpsAssistant = {
  kind: "model", model: "test-model",
  answer: () => (fail ? Promise.reject(fail) : Promise.resolve({ text: "Two orders are waiting.", model: "test-model-2", outcome: "ANSWERED", ...cost })),
};
const qa = (): AssistantDeps => ({ ...h.sys, requireMfa: true, env: "ci", assistant: chat });
const budgetOf = (tokens: number) => readAssistantBudget({ ...h.sys, requireMfa: true, monthlyTokenBudget: tokens }, actorAt(h, "ADMIN"));
const ask = (requestId: string) => askAssistant(qa(), { ...actorAt(h, "ADMIN"), requestId }, { question: "Is Jane Doe's order late?", history: [] });
const alerts = async () => (await db.owner.query<{ effect_key: string; payload: Record<string, unknown> }>("SELECT effect_key, payload FROM outbox WHERE topic = 'admin.alert' AND effect_key LIKE 'assistant-budget:%' ORDER BY id")).rows;
const use = (tokens: number, at: Date = h.clock.now()) => db.owner.query(
  "INSERT INTO ai_ops_runs (id, trigger, model, prompt_version, input_refs, outcome, input_tokens, output_tokens, created_at, finished_at) VALUES (gen_random_uuid(), 'ASK', 'test-model', 'ops-assistant-v1', '{}', 'ANSWERED', $1, 0, $2, $2)", [tokens, at]);

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  orderId = await placedOrder(db, h, 821);
});
afterAll(async () => { await db.dispose(); });
beforeEach(async () => {
  await clearAssistant(db);
  await db.owner.query("DELETE FROM outbox WHERE topic = 'admin.alert'");
  await setAssistantSwitch(db, true);
  h.clock.set("2027-01-15T17:00:00Z");
  cost = { inputTokens: 10, outputTokens: 5 };
  fail = null;
});

describe("assistant budget (09 §9)", () => {
  it("a question's tokens go into the run log, without the question, the answer or who asked", async () => {
    await ask("req_budget_1");
    const { rows } = await db.owner.query("SELECT * FROM ai_ops_runs");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ trigger: "ASK", outcome: "ANSWERED", model: "test-model-2", prompt_version: "ops-assistant-v1", input_tokens: 10, output_tokens: 5, suggestion: null, exception_id: null, action: null, input_refs: { request_id: "req_budget_1" } });
    expect(JSON.stringify(rows[0])).not.toMatch(/Jane|waiting|00000000-0000-7000-8000-000000000005/);

    // A question that failed is counted as what it is: the provider said no (FAILED), or nobody knows (UNKNOWN).
    fail = new AssistantError("BUSY", 429);
    await expect(ask("req_budget_2")).rejects.toMatchObject({ code: "RATE_LIMITED" });
    fail = new AssistantError("UNAVAILABLE", 503);
    await expect(ask("req_budget_3")).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    const outcomes = await db.owner.query("SELECT outcome, model, input_tokens FROM ai_ops_runs WHERE input_refs->>'request_id' IN ('req_budget_2', 'req_budget_3') ORDER BY input_refs->>'request_id'");
    expect(outcomes.rows).toEqual([{ outcome: "FAILED", model: "test-model", input_tokens: 0 }, { outcome: "UNKNOWN", model: "test-model", input_tokens: 0 }]);
  });

  it("the page shows this month's questions and suggestions together, to an ADMIN only", async () => {
    await ask("req_budget_4"); // 15
    const x = await raise(db, h, orderId, "PAYMENT_UNKNOWN");
    await suggestForExceptions(jobDeps(h, scripted("requery_payment").suggester, 100_000)); // 960
    await db.owner.query("UPDATE ai_ops_runs SET dismissed_by = '00000000-0000-7000-8000-000000000006', dismissed_at = now() WHERE exception_id = $1", [x]);
    await use(5000, new Date("2026-12-31T23:59:59Z")); // last month: not counted
    await use(7000, new Date("2027-02-01T00:00:00Z")); // next month: not counted
    const seen = await budgetOf(100_000);
    expect(seen).toEqual({ month: "2027-01", budget_tokens: 100_000, used_tokens: 975, percent: 0, state: "OK", suggestions: 1, dismissed: 1 });
    expect((await budgetOf(1200)).state).toBe("WARNED"); // 81%
    expect(await budgetOf(975)).toMatchObject({ percent: 100, state: "STOPPED" });
    for (const role of ["SUPPORT", "OPS", "FINANCE"] as const) await expect(readAssistantBudget({ ...h.sys, requireMfa: true }, actorAt(h, role))).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    expect((await readAssistantBudget({ ...h.sys, requireMfa: true }, actorAt(h, "ADMIN"))).budget_tokens).toBe(10_000_000); // the default allowance
  });

  it("at 80% every ADMIN is told once for the month, however many ticks and workers see it", async () => {
    cost = { inputTokens: 500, outputTokens: 290 };
    await ask("req_budget_5"); // 790 of 1000: 79%
    const worker = jobDeps(h, null, 1000); // even a worker with no model compares the count: questions spend from it
    await suggestForExceptions(worker);
    expect(await alerts()).toEqual([]);
    cost = { inputTokens: 10, outputTokens: 0 };
    await ask("req_budget_6"); // 800: 80%
    await Promise.all([suggestForExceptions(worker), suggestForExceptions(jobDeps(h, null, 1000)), suggestForExceptions(jobDeps(h, scripted().suggester, 1000))]);
    await suggestForExceptions(worker);
    expect(await alerts()).toEqual([{ effect_key: "assistant-budget:2027-01", payload: { template: "admin.assistant_budget", key: "2027-01", scope: "80" } }]);
    expect(worker.logger.lines.filter((l) => l["msg"] === "assistant.budget.warned").length).toBeLessThanOrEqual(1);
    expect((await budgetOf(1000)).state).toBe("WARNED");
    // The switch off: the assistant spends nothing, so nothing is compared.
    await db.owner.query("DELETE FROM outbox WHERE topic = 'admin.alert'");
    await setAssistantSwitch(db, false);
    await suggestForExceptions(worker);
    expect(await alerts()).toEqual([]);
  });

  it("at 100% the job stops asking and says so; questions still work; next month it starts again", async () => {
    const x = await raise(db, h, orderId, "PAYMENT_UNKNOWN");
    await use(1000);
    const model = scripted("requery_payment");
    const worker = jobDeps(h, model.suggester, 1000);
    expect(await suggestForExceptions(worker)).toEqual({ checked: 0, changed: 0, failed: 0 });
    await suggestForExceptions(worker);
    expect(model.asked).toEqual([]);
    expect(await runsFor(db, x)).toEqual([]);
    const said = worker.logger.lines.filter((l) => l["msg"] === "assistant.suggestions.stopped");
    expect(said).toHaveLength(2);
    expect(said[0]).toMatchObject({ level: "warn", reason: "MONTHLY_BUDGET_USED", month: "2027-01", used_tokens: 1000, budget_tokens: 1000 });
    expect(await budgetOf(1000)).toMatchObject({ percent: 100, state: "STOPPED" });
    expect(await alerts()).toHaveLength(1); // it passed 80% on the way
    expect((await ask("req_budget_7")).answer).toBe("Two orders are waiting."); // a person asking is not stopped

    h.clock.set("2027-02-01T00:05:00Z");
    expect(await suggestForExceptions(worker)).toEqual({ checked: 1, changed: 1, failed: 0 });
    expect(model.asked).toHaveLength(1);
    expect((await alerts()).map((a) => a.effect_key)).toEqual(["assistant-budget:2027-01", "assistant-budget:2027-02"]); // 960 of 1000 in the new month
  });

  it("the allowance running out part-way through a tick stops the rest of it", async () => {
    const ids = [await raise(db, h, orderId, "PAYMENT_UNKNOWN", {}, "P0"), await raise(db, h, orderId, "POS_UNKNOWN", {}, "P1"), await raise(db, h, orderId, "LATE_ORDER", {}, "P2")];
    const model = scripted();
    const worker = jobDeps(h, model.suggester, 1500); // each suggestion costs 960
    expect(await suggestForExceptions(worker)).toEqual({ checked: 3, changed: 2, failed: 0 });
    expect(model.asked).toHaveLength(2);
    expect(await runsFor(db, ids[2] ?? "")).toEqual([]);
    expect(worker.logger.lines.filter((l) => l["msg"] === "assistant.suggestions.stopped")).toHaveLength(1);
    expect(await alerts()).toHaveLength(1);
  });

  it("automatic actions stay off: the switch has no row, and the run log holds no applied step nobody pressed", async () => {
    expect((await db.owner.query("SELECT enabled FROM capabilities WHERE key = 'ops.ai_auto_actions'")).rows).toEqual([]);
    await raise(db, h, orderId, "PAYMENT_UNKNOWN");
    await suggestForExceptions(jobDeps(h, scripted("requery_payment").suggester));
    expect((await db.owner.query("SELECT action_status, approved_by FROM ai_ops_runs WHERE trigger = 'SCHEDULED'")).rows).toEqual([{ action_status: "OFFERED", approved_by: null }]);
    expect((await db.owner.query("SELECT count(*)::int AS n FROM audit_log WHERE action LIKE 'exception.%' AND occurred_at >= $1", [h.clock.now()])).rows[0]?.n).toBe(0);
  });
});
