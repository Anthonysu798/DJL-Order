// The scheduled assistant over HTTP, as the console calls it (09 §9, §12): the routes sit behind the console's door,
// roles are the exception sheet's own, the allowance comes from the API's settings, and the 80% email reaches an ADMIN.
import { suggestForExceptions, type readAssistantBudget, type readSuggestion } from "@maple/core";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scripted } from "./assistantOps.fixture.ts";
import { codeOf, openConsole, REASON, type Console, type Session } from "./console.fixture.ts";

let w: Console;
let admin: Session;
let ops: Session;
let support: Session;
let x: string;
let suggestion: string;
type AssistantBudget = Awaited<ReturnType<typeof readAssistantBudget>>;
type SuggestionRead = Awaited<ReturnType<typeof readSuggestion>>;
const tick = (budget: number) => suggestForExceptions({ pool: w.admin.pool, clock: w.clock, logger: memoryLogger(), suggester: scripted("mark_pos_confirmed").suggester, monthlyTokenBudget: budget });
const json = async <T>(res: Response) => (await res.json()) as T;

beforeAll(async () => {
  w = await openConsole();
  admin = await w.staffSignIn("admin@test.maple");
  ops = await w.staffSignIn("ops@test.maple");
  support = await w.staffSignIn("support@test.maple");
  await w.db.owner.query("DELETE FROM order_exceptions"); // the seed's own would be asked about first
  x = (await w.db.owner.query<{ id: string }>(
    "INSERT INTO order_exceptions (id, store_id, type, severity, sla_due_at, created_at) SELECT gen_random_uuid(), id, 'POS_UNKNOWN', 'P1', $1::timestamptz + interval '30 minutes', $1 FROM stores ORDER BY id LIMIT 1 RETURNING id",
    [w.clock.now()])).rows[0]?.id ?? "";
  await tick(10_000_000);
  suggestion = (await w.db.owner.query<{ id: string }>("SELECT id FROM ai_ops_runs WHERE exception_id = $1", [x])).rows[0]?.id ?? "";
});
afterAll(async () => { await w.dispose(); });

describe("the assistant's console routes (09 §9, §12)", () => {
  it("are closed to anyone who is not staff with the second step done", async () => {
    const mailbox = await w.emailSignIn("ops@test.maple"); // the emailed code alone
    const customer = await w.emailSignIn("alice@test.maple");
    for (const who of [null, mailbox, customer]) {
      for (const path of [`/v1/admin/exceptions/${x}/suggestion`, "/v1/admin/assistant/budget"]) {
        const res = await w.call(who, "GET", path);
        expect([res.status, await codeOf(res)], path).toEqual([404, "NOT_FOUND"]);
      }
      const res = await w.call(who, "POST", `/v1/admin/assistant/suggestions/${suggestion}/dismiss`);
      expect([res.status, await codeOf(res)]).toEqual([404, "NOT_FOUND"]);
    }
    expect(await w.count("ai_ops_runs WHERE dismissed_at IS NOT NULL")).toBe(0);
  });

  it("the month's count uses the API's own allowance, and only an ADMIN sees it", async () => {
    const res = await w.call(admin, "GET", "/v1/admin/assistant/budget");
    expect(res.status).toBe(200);
    const seen = await json<AssistantBudget>(res);
    expect(seen).toEqual({ month: "2026-12", budget_tokens: 10_000_000, used_tokens: 960, percent: 0, state: "OK", suggestions: 1, dismissed: 0 });
    const small = w.appWith({ OPS_ASSISTANT_MONTHLY_TOKENS: "1200" });
    expect(await json<AssistantBudget>(await w.call(admin, "GET", "/v1/admin/assistant/budget", undefined, {}, small))).toMatchObject({ budget_tokens: 1200, percent: 80, state: "WARNED" });
    for (const s of [ops, support]) expect(await codeOf(await w.call(s, "GET", "/v1/admin/assistant/budget"))).toBe("ROLE_NOT_ALLOWED");
  });

  it("reading, applying and dismissing follow the roles of the exception sheet", async () => {
    const path = `/v1/admin/exceptions/${x}/suggestion`;
    const forSupport = await json<SuggestionRead>(await w.call(support, "GET", path));
    expect(Object.keys(forSupport.suggestion ?? {}).sort()).toEqual(["applied", "apply", "created_at", "exception_id", "id", "may_act", "model", "stale", "text"]);
    expect(forSupport.suggestion).toMatchObject({ id: suggestion, exception_id: x, apply: null, may_act: false });
    expect((await json<SuggestionRead>(await w.call(ops, "GET", path))).suggestion).toMatchObject({ apply: "mark_pos_confirmed", may_act: true });
    expect(await codeOf(await w.call(ops, "GET", "/v1/admin/exceptions/not-a-uuid/suggestion"))).toBe("VALIDATION_FAILED");
    expect(await codeOf(await w.call(ops, "GET", "/v1/admin/exceptions/00000000-0000-7000-8000-00000000dead/suggestion"))).toBe("NOT_FOUND");

    const apply = `/v1/admin/assistant/suggestions/${suggestion}/apply`;
    const dismiss = `/v1/admin/assistant/suggestions/${suggestion}/dismiss`;
    // Strict bodies: an unknown field, or an action that is not an exception action, never reaches the service.
    expect(await codeOf(await w.call(ops, "POST", apply, { action: "mark_pos_confirmed", expected_version: 0, reason: REASON, also: "refund" }))).toBe("VALIDATION_FAILED");
    expect(await codeOf(await w.call(ops, "POST", apply, { action: "refund", amount_cents: 5000, reason: REASON }))).toBe("VALIDATION_FAILED");
    expect(await codeOf(await w.call(ops, "POST", apply, { action: "redispatch", expected_version: 0, reason: REASON }))).toBe("VALIDATION_FAILED"); // not the step offered
    expect(await codeOf(await w.call(support, "POST", apply, { action: "mark_pos_confirmed", expected_version: 0, reason: REASON }))).toBe("ROLE_NOT_ALLOWED");
    expect(await codeOf(await w.call(support, "POST", dismiss))).toBe("ROLE_NOT_ALLOWED");
    expect(await codeOf(await w.call(ops, "POST", dismiss, undefined, { "Idempotency-Key": "short" }))).toBe("VALIDATION_FAILED");
    expect(await w.count("ai_ops_runs WHERE dismissed_at IS NOT NULL OR action_status = 'APPLIED'")).toBe(0);

    const done = await w.call(ops, "POST", dismiss);
    expect([done.status, await json<SuggestionRead>(done)]).toEqual([200, { suggestion: null }]);
    expect(await json<SuggestionRead>(await w.call(ops, "GET", path))).toEqual({ suggestion: null });
    expect(await w.count("audit_log WHERE action = 'assistant.suggestion.dismiss' AND target_id = $1 AND actor_kind = 'ADMIN'", [suggestion])).toBe(1);
  });

  it("at 80% of the month the email goes to every ADMIN, once", async () => {
    await tick(1200); // 960 of 1200
    await tick(1200);
    const mine = (await w.alerts()).filter((m) => m.subject === "admin.assistant_budget");
    expect(mine.map((m) => [m.to, m.body])).toEqual([["admin@test.maple", JSON.stringify({ key: "2026-12", scope: "80" })]]);
    await tick(1200);
    expect((await w.alerts()).filter((m) => m.subject === "admin.assistant_budget")).toHaveLength(1);
  });
});
