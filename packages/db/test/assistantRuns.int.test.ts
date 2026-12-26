// 0070 (09 §9): the assistant's run log. Only the worker and the audited staff services (app_system) reach it; the
// api's and the mcp's own role has no grant and no policy, whoever is signed in. A run is a record: it can be
// finished, applied or dismissed, never removed. There is no way to write down a suggestion to move money.
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DbActorContext } from "../src/rls/index.ts";
import { tenantIds, tid } from "./fixtures/tenantFixture.ts";
import { asActor, createTestDb, type TestDb } from "./fixtures/testDb.ts";

const A = tenantIds("a");
const B = tenantIds("b");
const customerA: DbActorContext = { kind: "customer", userId: A.customer, actorKey: `user:${A.customer}` };
const merchantA: DbActorContext = { kind: "merchant_user", userId: A.merchantUser, merchantIds: [A.merchant] };
const EXC_A = tid("a", 900);
const EXC_B = tid("b", 900);
const RUN_A = tid("a", 901);

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb({ fixtures: true });
  for (const [id, t] of [[EXC_A, A], [EXC_B, B]] as const) {
    await db.owner.query("INSERT INTO order_exceptions (id, order_id, store_id, type, severity, sla_due_at) VALUES ($1, $2, $3, 'POS_UNKNOWN', 'P1', now() + interval '30 minutes')", [id, t.order, t.store]);
  }
  await db.owner.query(
    `INSERT INTO ai_ops_runs (id, trigger, model, prompt_version, input_refs, exception_id, outcome, suggestion, action, action_status, input_tokens, output_tokens, finished_at)
     VALUES ($1, 'SCHEDULED', 'test-model', 'ops-suggest-v1', $2, $3, 'SUGGESTED', 'Look the payment up again.', 'requery_payment', 'OFFERED', 900, 60, now())`,
    [RUN_A, JSON.stringify({ exception_id: EXC_A }), EXC_A]);
});
afterAll(async () => { await db.dispose(); });

const system = <T>(fn: (c: pg.Client) => Promise<T>) => asActor(db, null, fn, "app_system");
/** A statement that must fail, without ending the transaction around it. */
async function refused(c: pg.Client, sql: string, params: unknown[], why: RegExp): Promise<void> {
  await c.query("SAVEPOINT s");
  await expect(c.query(sql, params), sql).rejects.toThrow(why);
  await c.query("ROLLBACK TO SAVEPOINT s");
}
const INSERT = `INSERT INTO ai_ops_runs (id, trigger, model, prompt_version, input_refs, exception_id, outcome, suggestion, action, action_status, approved_by, finished_at)
  VALUES (gen_random_uuid(), $1, 'test-model', 'v1', $2::jsonb, $3, $4, $5, $6, $7, $8, CASE WHEN $4 = 'PENDING' THEN NULL ELSE now() END)`;
const row = (over: Partial<Record<"trigger" | "refs" | "exception" | "outcome" | "suggestion" | "action" | "status" | "by", string | null>> = {}) => {
  const r = { trigger: "SCHEDULED", refs: "{}", exception: EXC_B, outcome: "SUGGESTED", suggestion: "Words.", action: null, status: null, by: null, ...over };
  return [r.trigger, r.refs, r.exception, r.outcome, r.suggestion, r.action, r.status, r.by];
};

describe("0070 assistant run log", () => {
  it("RT-021: the api's role reads and writes no run, as a customer, as a restaurant or as nobody", async () => {
    for (const ctx of [customerA, merchantA, null]) {
      await asActor(db, ctx, async (c) => {
        await refused(c, "SELECT 1 FROM ai_ops_runs LIMIT 1", [], /permission denied/);
        await refused(c, INSERT, row(), /permission denied/);
        await refused(c, "UPDATE ai_ops_runs SET dismissed_at = now(), dismissed_by = $1 WHERE id = $2", [A.customer, RUN_A], /permission denied/);
        await refused(c, "DELETE FROM ai_ops_runs", [], /permission denied/);
      });
    }
    await asActor(db, null, (c) => refused(c, "SELECT 1 FROM ai_ops_runs LIMIT 1", [], /permission denied/), "app_catalog_ro");
  });

  it("row-level security is on, with the system policy only", async () => {
    const t = (await db.owner.query("SELECT relrowsecurity FROM pg_class WHERE relname = 'ai_ops_runs'")).rows[0];
    expect(t).toEqual({ relrowsecurity: true });
    const policies = await db.owner.query("SELECT policyname, roles::text[] AS roles FROM pg_policies WHERE tablename = 'ai_ops_runs' ORDER BY 1");
    expect(policies.rows).toEqual([{ policyname: "system_all", roles: ["app_system"] }]);
  });

  it("the worker's role writes a run, finishes it and records who dismissed it, and cannot remove it", async () => {
    await system(async (c) => {
      expect((await c.query("SELECT input_tokens + output_tokens AS tokens FROM ai_ops_runs WHERE id = $1", [RUN_A])).rows).toEqual([{ tokens: 960 }]);
      expect((await c.query(INSERT, row({ outcome: "PENDING", suggestion: null }))).rowCount).toBe(1);
      expect((await c.query("UPDATE ai_ops_runs SET outcome = 'NOTHING', finished_at = now() WHERE exception_id = $1 AND outcome = 'PENDING'", [EXC_B])).rowCount).toBe(1);
      expect((await c.query("UPDATE ai_ops_runs SET dismissed_by = $1, dismissed_at = now() WHERE id = $2", [A.merchantUser, RUN_A])).rowCount).toBe(1);
      await refused(c, "DELETE FROM ai_ops_runs WHERE id = $1", [RUN_A], /permission denied/);
      await refused(c, "TRUNCATE ai_ops_runs", [], /permission denied/);
    });
  });

  it("one request at a time per exception", async () => {
    await system(async (c) => {
      await c.query(INSERT, row({ outcome: "PENDING", suggestion: null }));
      await refused(c, INSERT, row({ outcome: "PENDING", suggestion: null }), /ai_ops_runs_one_pending/);
      expect((await c.query(`${INSERT} ON CONFLICT (exception_id) WHERE outcome = 'PENDING' DO NOTHING`, row({ outcome: "PENDING", suggestion: null }))).rowCount).toBe(0);
    });
  });

  it("09 §9: a step outside the console's own four cannot be written down, and an applied one names the person", async () => {
    await system(async (c) => {
      for (const action of ["refund", "capture_payment", "void_payment", "cancel_order", "set_capability", "send_message", "resolve"]) {
        await refused(c, INSERT, row({ action, status: "OFFERED" }), /ai_ops_runs_action_check/);
      }
      for (const action of ["requery_payment", "mark_pos_confirmed", "redispatch", "requery_delivery"]) expect((await c.query(INSERT, row({ action, status: "OFFERED" }))).rowCount).toBe(1);
      await refused(c, INSERT, row({ action: "redispatch", status: "APPLIED" }), /ai_ops_runs_action_status_check/);
      await refused(c, INSERT, row({ action: "redispatch", status: "OFFERED", by: A.merchantUser }), /ai_ops_runs_action_status_check/);
      await refused(c, INSERT, row({ action: "redispatch", status: "AUTO" }), /ai_ops_runs_action_status_check/);
      await refused(c, INSERT, row({ status: "OFFERED" }), /ai_ops_runs_action_status_check/);
      expect((await c.query(INSERT, row({ action: "redispatch", status: "APPLIED", by: A.merchantUser }))).rowCount).toBe(1);
    });
  });

  it("words are kept only for a suggestion about an exception, and a question's row holds none", async () => {
    await system(async (c) => {
      expect((await c.query(INSERT, row({ trigger: "ASK", exception: null, outcome: "ANSWERED", suggestion: null, refs: "{\"request_id\":\"req_1\"}" }))).rowCount).toBe(1);
      await refused(c, INSERT, row({ trigger: "ASK", exception: null, outcome: "ANSWERED", suggestion: "What the admin asked" }), /ai_ops_runs_suggestion_check/);
      await refused(c, INSERT, row({ trigger: "ASK", outcome: "ANSWERED", suggestion: null }), /ai_ops_runs_scheduled_check/);
      await refused(c, INSERT, row({ exception: null }), /ai_ops_runs_s(uggestion|cheduled)_check/);
      await refused(c, INSERT, row({ outcome: "NOTHING" }), /ai_ops_runs_suggestion_check/);
      await refused(c, INSERT, row({ suggestion: null }), /ai_ops_runs_suggestion_check/);
      await refused(c, INSERT, row({ suggestion: "x".repeat(2001) }), /ai_ops_runs_suggestion_check/);
      await refused(c, INSERT, row({ trigger: "ON_EXCEPTION", exception: null, outcome: "NOTHING", suggestion: null }), /ai_ops_runs_trigger_check/);
      await refused(c, INSERT, row({ outcome: "APPLIED" }), /ai_ops_runs_outcome_check/);
      await refused(c, INSERT, row({ refs: "[]" }), /ai_ops_runs_refs_check/);
    });
  });

  it("tokens are never negative, a finished run has its time, and a dismissal has both its fields", async () => {
    await system(async (c) => {
      await refused(c, "UPDATE ai_ops_runs SET input_tokens = -1 WHERE id = $1", [RUN_A], /ai_ops_runs_input_tokens_check/);
      await refused(c, "UPDATE ai_ops_runs SET output_tokens = -1 WHERE id = $1", [RUN_A], /ai_ops_runs_output_tokens_check/);
      await refused(c, "UPDATE ai_ops_runs SET finished_at = NULL WHERE id = $1", [RUN_A], /ai_ops_runs_finished_check/);
      await refused(c, "UPDATE ai_ops_runs SET dismissed_at = now() WHERE id = $1", [RUN_A], /ai_ops_runs_dismissed_check/);
      await refused(c, "UPDATE ai_ops_runs SET dismissed_by = $2 WHERE id = $1", [RUN_A, A.merchantUser], /ai_ops_runs_dismissed_check/);
      await refused(c, "UPDATE ai_ops_runs SET exception_id = gen_random_uuid() WHERE id = $1", [RUN_A], /foreign key/);
    });
  });
});
