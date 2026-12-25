// What a person does with a suggestion (09 §9): read it on the exception sheet or the support case, dismiss it, or
// carry out the step it names. "Apply" is the person's own action: it goes through `actOnException`, with the same
// role rule, expected version, second proof and audit row as the sheet's button. The assistant applies nothing.
import { AppError, type AssistantBudget, type AssistantSuggestion, type ExceptionActionResult, type ExceptionRow, type SuggestedStep, type SuggestionApply, type SuggestionRead } from "@maple/contracts";
import type { PoolClient } from "pg";
import { capabilityEnabled } from "../access/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { allowRoles, writeAudit, type AdminActor, type AdminDeps } from "./adminAccess.ts";
import { countBudget, DEFAULT_MONTHLY_TOKENS, monthOf } from "./assistantRuns.ts";
import { actOnException, mayAct } from "./exceptionActions.ts";
import { FACTS_HASH } from "./suggestExceptions.ts";

const SWITCH = "ops.ai_assistant";
const VIEWERS = ["SUPPORT", "OPS", "FINANCE", "ADMIN"] as const;
const CASE_ROLES = ["SUPPORT", "OPS", "ADMIN"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface SuggestionDeps extends AdminDeps { readonly monthlyTokenBudget?: number }

interface RunRow {
  id: string; exception_id: string; suggestion: string; model: string; created_at: Date; action: SuggestedStep | null; action_status: "OFFERED" | "APPLIED" | null;
  dismissed_at: Date | null; facts: string | null; type: ExceptionRow["type"]; status: string; now_facts: string;
}

const RUN_SELECT = `SELECT r.id, r.exception_id, r.suggestion, r.model, r.created_at, r.action, r.action_status, r.dismissed_at, r.input_refs->>'facts' AS facts,
    x.type, x.status, ${FACTS_HASH} AS now_facts
  FROM ai_ops_runs r JOIN order_exceptions x ON x.id = r.exception_id WHERE r.outcome = 'SUGGESTED'`;

function may(actor: AdminActor, type: ExceptionRow["type"]): boolean {
  try { mayAct(actor, { type }); return true; } catch { return false; }
}

function view(r: RunRow, actor: AdminActor): AssistantSuggestion {
  const stale = r.facts !== r.now_facts;
  const mayActOnIt = may(actor, r.type);
  // The step is offered for the facts the suggestion was written from, on an open item, to someone who may take it.
  const offered = r.action_status === "OFFERED" && !stale && r.status !== "RESOLVED" && mayActOnIt;
  return { id: r.id, exception_id: r.exception_id, text: r.suggestion, model: r.model, created_at: r.created_at.toISOString(), stale, apply: offered ? r.action : null,
    applied: r.action_status === "APPLIED", may_act: mayActOnIt };
}

/** The newest suggestion for an item. Dismissed: nothing is shown until the item's facts change and a new one is written. */
async function latest(tx: PoolClient, exceptionId: string, actor: AdminActor): Promise<SuggestionRead> {
  if (!(await capabilityEnabled(tx, SWITCH))) return { suggestion: null };
  const r = (await tx.query<RunRow>(`${RUN_SELECT} AND r.exception_id = $1 ORDER BY r.created_at DESC, r.id DESC LIMIT 1`, [exceptionId])).rows[0];
  return { suggestion: r && !r.dismissed_at ? view(r, actor) : null };
}

export async function readSuggestion(deps: AdminDeps, actor: AdminActor, exceptionId: string): Promise<SuggestionRead> {
  allowRoles(actor, VIEWERS);
  if (!UUID.test(exceptionId)) throw new AppError("NOT_FOUND", "Exception not found");
  return inSystemTx(deps.pool, async (tx) => {
    if (!(await tx.query("SELECT 1 FROM order_exceptions WHERE id = $1", [exceptionId])).rowCount) throw new AppError("NOT_FOUND", "Exception not found");
    return latest(tx, exceptionId, actor);
  });
}

/** A report's page shows the suggestion written for the queue item behind it (an allergy report has its own item). */
export async function readCaseSuggestion(deps: AdminDeps, actor: AdminActor, caseId: string): Promise<SuggestionRead> {
  // Someone who may not open cases is told what they would be told about a case that does not exist.
  if (!CASE_ROLES.some((r) => r === actor.role) || !UUID.test(caseId)) throw new AppError("NOT_FOUND", "Case not found");
  return inSystemTx(deps.pool, async (tx) => {
    const c = (await tx.query<{ order_id: string | null; category: string }>("SELECT order_id, category FROM support_cases WHERE id = $1", [caseId])).rows[0];
    if (!c) throw new AppError("NOT_FOUND", "Case not found");
    if (!c.order_id) return { suggestion: null };
    const x = (await tx.query<{ id: string }>("SELECT id FROM order_exceptions WHERE order_id = $1 AND type = $2 AND status <> 'RESOLVED' LIMIT 1",
      [c.order_id, c.category === "ALLERGY" ? "ALLERGY_REPORT" : "CUSTOMER_REPORT"])).rows[0];
    return x ? latest(tx, x.id, actor) : { suggestion: null };
  });
}

async function lockRun(tx: PoolClient, id: string): Promise<RunRow> {
  if (!UUID.test(id) || !(await capabilityEnabled(tx, SWITCH))) throw new AppError("NOT_FOUND", "Suggestion not found");
  const r = (await tx.query<RunRow>(`${RUN_SELECT} AND r.id = $1 FOR UPDATE OF r`, [id])).rows[0];
  if (!r) throw new AppError("NOT_FOUND", "Suggestion not found");
  return r;
}

/** Whoever may act on the item may put its suggestion away. Kept in the run log: how often suggestions are dismissed is
 *  how we learn whether they help (09 §9). Doing it twice changes nothing. */
export async function dismissSuggestion(deps: AdminDeps, actor: AdminActor, id: string): Promise<SuggestionRead> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const r = await lockRun(tx, id);
    mayAct(actor, r);
    if (r.dismissed_at) return { suggestion: null };
    await tx.query("UPDATE ai_ops_runs SET dismissed_by = $2, dismissed_at = $3 WHERE id = $1", [id, actor.userId, now]);
    await writeAudit(tx, actor, { action: "assistant.suggestion.dismiss", targetKind: "ai_ops_run", targetId: id, before: null, after: { exception_id: r.exception_id }, reason: null, now });
    return { suggestion: null };
  });
}

/** Carries out the step a suggestion names, as the person who pressed it. The body is the exception action itself
 *  (their reason, the version they saw): nothing the model wrote is passed on. */
export async function applySuggestion(deps: AdminDeps, actor: AdminActor, id: string, body: SuggestionApply): Promise<ExceptionActionResult> {
  const run = await inSystemTx(deps.pool, async (tx) => {
    const r = await lockRun(tx, id);
    mayAct(actor, r);
    // Checked here as well as in the action: `requery_payment` carries no version, and a closed item is not looked up again.
    if (r.dismissed_at || r.status === "RESOLVED" || r.action_status !== "OFFERED" || r.facts !== r.now_facts || r.action !== body.action) throw new AppError("VALIDATION_FAILED", "This suggestion no longer fits the item. Reload and decide from the item itself.");
    return r;
  });
  const result = await actOnException(deps, actor, run.exception_id, body); // role, version, second proof and audit: all in there
  await recordApplied(deps, actor, run, body);
  return result;
}

/** Marks the run after the action. The action is done and has its own audit row by now, so a failure here (the limit on
 *  writes a minute, a lost connection) must not tell the person that it failed: they would do it again. */
async function recordApplied(deps: AdminDeps, actor: AdminActor, run: RunRow, body: SuggestionApply): Promise<void> {
  const now = deps.clock.now();
  try {
    await inSystemTx(deps.pool, async (tx) => {
      const { rowCount } = await tx.query("UPDATE ai_ops_runs SET action_status = 'APPLIED', approved_by = $2 WHERE id = $1 AND action_status = 'OFFERED'", [run.id, actor.userId]);
      if (rowCount) await writeAudit(tx, actor, { action: "assistant.suggestion.apply", targetKind: "ai_ops_run", targetId: run.id, before: null, after: { exception_id: run.exception_id, step: body.action }, reason: null, now });
    });
  } catch (error) {
    deps.logger.error("assistant.apply_not_recorded", { run_id: run.id, exception_id: run.exception_id, err: error });
  }
}

/** The month's tokens against the allowance, for /admin/assistant. */
export async function readAssistantBudget(deps: SuggestionDeps, actor: AdminActor): Promise<AssistantBudget> {
  allowRoles(actor, ["ADMIN"]);
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const b = await countBudget(tx, deps.monthlyTokenBudget ?? DEFAULT_MONTHLY_TOKENS, now);
    const n = (await tx.query<{ suggestions: number; dismissed: number }>(
      `SELECT count(*) FILTER (WHERE outcome = 'SUGGESTED')::int AS suggestions, count(*) FILTER (WHERE dismissed_at IS NOT NULL)::int AS dismissed
       FROM ai_ops_runs WHERE created_at >= $1 AND created_at < $2`, [...monthOf(now)])).rows[0];
    return { month: b.month, budget_tokens: b.budgetTokens, used_tokens: b.usedTokens, percent: b.percent, state: b.state, suggestions: n?.suggestions ?? 0, dismissed: n?.dismissed ?? 0 };
  });
}
