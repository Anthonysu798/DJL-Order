// The assistant's run log and its monthly token budget (09 §9). Every request to the model leaves one row in
// `ai_ops_runs` (0068): a scheduled suggestion, or a question on /admin/assistant. A question's row holds sizes only:
// what was asked and answered is not stored (09 §9a). The budget is counted from these rows, so it counts both.
import type { Logger } from "@maple/observability";
import type { ClientBase, Pool } from "pg";
import { enqueueEffect } from "../outbox/index.ts";

// TODO(product): the monthly allowance. 10 million tokens is about $60 at Opus 5.6 list prices if most are input.
export const DEFAULT_MONTHLY_TOKENS = 10_000_000;
/** 09 §9: every ADMIN is told once in the month, when this share of the allowance is used. */
export const BUDGET_WARN_PERCENT = 80;
const NIL_AGGREGATE = "00000000-0000-0000-0000-000000000000";

export interface BudgetCount {
  /** The UTC calendar month, `2026-12`: the provider bills by it. */
  readonly month: string;
  readonly budgetTokens: number;
  readonly usedTokens: number;
  readonly percent: number;
  /** STOPPED: nothing new is asked for on a schedule until the month ends (fail closed). */
  readonly state: "OK" | "WARNED" | "STOPPED";
}

/** A failure of the port, read by its fields (core may not import the adapter's class, only its types). */
export function assistantFailure(e: unknown): { readonly kind: "BUSY" | "UNAVAILABLE" | "REJECTED" | "UNKNOWN"; readonly inputTokens: number; readonly outputTokens: number } {
  const o: Record<string, unknown> = e instanceof Error ? { ...e } : {};
  const kind = o["kind"] === "BUSY" || o["kind"] === "UNAVAILABLE" || o["kind"] === "REJECTED" ? o["kind"] : "UNKNOWN";
  const n = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : 0);
  return { kind, inputTokens: n(o["inputTokens"]), outputTokens: n(o["outputTokens"]) };
}

/** BUSY and REJECTED are answers: the provider did not carry the request out. Anything else (no answer in time, a 5xx)
 *  may have been carried out and billed: UNKNOWN, and never sent again straight away (AGENTS §5). */
export const failedOutcome = (kind: "BUSY" | "UNAVAILABLE" | "REJECTED" | "UNKNOWN"): "FAILED" | "UNKNOWN" => (kind === "BUSY" || kind === "REJECTED" ? "FAILED" : "UNKNOWN");

/** The UTC calendar month `now` is in, as [from, to). Both ends are computed here: adding a month in SQL would use the
 *  database session's time zone. */
export const monthOf = (now: Date): readonly [Date, Date] => [new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))];

export async function countBudget(q: Pick<ClientBase, "query">, budgetTokens: number, now: Date): Promise<BudgetCount> {
  const { rows } = await q.query<{ used: string }>(
    "SELECT COALESCE(sum(input_tokens::bigint + output_tokens), 0)::text AS used FROM ai_ops_runs WHERE created_at >= $1 AND created_at < $2", [...monthOf(now)]);
  const usedTokens = Number(rows[0]?.used ?? "0");
  const percent = Math.floor((usedTokens * 100) / budgetTokens);
  return { month: now.toISOString().slice(0, 7), budgetTokens, usedTokens, percent, state: percent >= 100 ? "STOPPED" : percent >= BUDGET_WARN_PERCENT ? "WARNED" : "OK" };
}

/** Counts the month and, past 80%, queues the one email of the month to every ADMIN: the effect key holds the month, so
 *  a second run, a second worker or the api asking at the same moment queue nothing more. */
export async function warnWhenBudgetIsNear(tx: ClientBase, budgetTokens: number, now: Date, logger: Logger): Promise<BudgetCount> {
  const count = await countBudget(tx, budgetTokens, now);
  if (count.percent < BUDGET_WARN_PERCENT) return count;
  const queued = await enqueueEffect(tx, {
    topic: "admin.alert", aggregateId: NIL_AGGREGATE, effectKey: `assistant-budget:${count.month}`, availableAt: now,
    payload: { template: "admin.assistant_budget", key: count.month, scope: String(Math.min(count.percent, 999)) },
  });
  if (queued) logger.warn("assistant.budget.warned", { month: count.month, percent: count.percent, used_tokens: count.usedTokens, budget_tokens: budgetTokens });
  return count;
}

export interface AskRun {
  readonly model: string;
  readonly promptVersion: string;
  readonly requestId: string;
  readonly outcome: "ANSWERED" | "DECLINED" | "CUT_SHORT" | "FAILED" | "UNKNOWN";
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/** One question on /admin/assistant, after the provider answered or failed. Losing this row must not lose the answer:
 *  a failure here is logged as an error (the month's count is then short by this one request) and swallowed. The worker
 *  compares the count with the allowance every few minutes (suggestExceptions.ts), so the 80% email covers questions too. */
export async function logAskRun(deps: { readonly pool: Pool; readonly logger: Logger }, run: AskRun, now: Date): Promise<void> {
  try {
    await deps.pool.query(
      `INSERT INTO ai_ops_runs (id, trigger, model, prompt_version, input_refs, outcome, input_tokens, output_tokens, created_at, finished_at)
       VALUES (gen_random_uuid(), 'ASK', $1, $2, $3, $4, $5, $6, $7, $7)`,
      [run.model.slice(0, 80), run.promptVersion, JSON.stringify({ request_id: run.requestId.slice(0, 80) }), run.outcome, run.inputTokens, run.outputTokens, now]);
  } catch (error) {
    deps.logger.error("assistant.run_not_logged", { trigger: "ASK", err: error });
  }
}
