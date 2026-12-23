// Outbox dispatcher (runs in the worker as app_system). At-least-once delivery with a lease:
// claim → call handler → settle. A crash mid-call leaves the row IN_FLIGHT until the lease passes; it is then marked
// UNKNOWN for reconciliation, never re-sent blind (AGENTS §5: unknown provider outcome → UNKNOWN, reconcile by query).
import type { Pool } from "pg";
import type { Logger } from "@maple/observability";
import type { OutboxTopic } from "./enqueueEffect.ts";

export interface OutboxRow {
  readonly id: string;
  readonly topic: OutboxTopic;
  readonly aggregateId: string;
  readonly effectKey: string;
  readonly payload: Record<string, unknown>;
  readonly attempts: number;
}

export type Outcome =
  | { readonly kind: "DONE" }
  | { readonly kind: "RETRY"; readonly error: string } // provider said "not done, try again" (e.g. 429 before send)
  | { readonly kind: "UNKNOWN"; readonly error: string } // sent, outcome unknown (timeout, 5xx after send)
  | { readonly kind: "DEAD"; readonly error: string }; // permanent failure; opens an exception downstream

export type OutboxHandler = (row: OutboxRow) => Promise<Outcome>;
export type OutboxHandlers = Partial<Record<OutboxTopic, OutboxHandler>>;

export interface DispatchOptions {
  readonly pool: Pool;
  readonly handlers: OutboxHandlers;
  readonly now: Date;
  readonly logger: Logger;
  readonly batchSize?: number;
  readonly leaseMs?: number;
  readonly maxAttempts?: number;
}

export interface DispatchReport { claimed: number; done: number; retried: number; unknown: number; dead: number; expiredLeases: number }

export function backoffMs(attempts: number): number {
  return Math.min(1_000 * 2 ** Math.max(0, attempts - 1), 15 * 60_000);
}

export async function dispatchOnce(opts: DispatchOptions): Promise<DispatchReport> {
  const report: DispatchReport = { claimed: 0, done: 0, retried: 0, unknown: 0, dead: 0, expiredLeases: 0 };
  report.expiredLeases = await expireLeases(opts.pool, opts.now);
  const rows = await claim(opts.pool, opts.now, opts.batchSize ?? 20, opts.leaseMs ?? 60_000);
  report.claimed = rows.length;
  for (const row of rows) {
    const outcome = await runHandler(opts, row);
    const settled = await settle(opts.pool, row, outcome, opts.now, opts.maxAttempts ?? 8);
    if (settled === "DONE") report.done++;
    else if (settled === "PENDING") report.retried++;
    else if (settled === "UNKNOWN") report.unknown++;
    else report.dead++;
    opts.logger.info("outbox.settled", { outbox_id: row.id, topic: row.topic, effect_key: row.effectKey, outcome: settled, attempts: row.attempts });
  }
  return report;
}

async function runHandler(opts: DispatchOptions, row: OutboxRow): Promise<Outcome> {
  const handler = opts.handlers[row.topic];
  if (!handler) return { kind: "DEAD", error: `no handler for ${row.topic}` };
  try {
    return await handler(row);
  } catch (error) {
    // A handler that throws did not say whether the provider acted: treat as unknown, never as retryable.
    opts.logger.error("outbox.handler_threw", { outbox_id: row.id, topic: row.topic, err: error });
    return { kind: "UNKNOWN", error: error instanceof Error ? error.name : "thrown" };
  }
}

async function claim(pool: Pool, now: Date, limit: number, leaseMs: number): Promise<OutboxRow[]> {
  const res = await pool.query<{ id: string; topic: OutboxTopic; aggregate_id: string; effect_key: string; payload: Record<string, unknown>; attempts: number }>(
    `UPDATE outbox SET status = 'IN_FLIGHT', attempts = attempts + 1, available_at = $2::timestamptz + make_interval(secs => $3::double precision / 1000)
     WHERE id IN (SELECT id FROM outbox WHERE status = 'PENDING' AND available_at <= $2 ORDER BY available_at, id LIMIT $1 FOR UPDATE SKIP LOCKED)
     RETURNING id, topic, aggregate_id, effect_key, payload, attempts`,
    [limit, now, leaseMs],
  );
  return res.rows.map((r) => ({ id: String(r.id), topic: r.topic, aggregateId: r.aggregate_id, effectKey: r.effect_key, payload: r.payload, attempts: r.attempts }));
}

async function settle(pool: Pool, row: OutboxRow, outcome: Outcome, now: Date, maxAttempts: number): Promise<"DONE" | "PENDING" | "UNKNOWN" | "DEAD"> {
  let status: "DONE" | "PENDING" | "UNKNOWN" | "DEAD" = outcome.kind === "RETRY" ? "PENDING" : outcome.kind;
  if (status === "PENDING" && row.attempts >= maxAttempts) status = "DEAD";
  const next = status === "PENDING" ? new Date(now.getTime() + backoffMs(row.attempts)) : now;
  await pool.query(
    `UPDATE outbox SET status = $2, available_at = $3, last_error = $4 WHERE id = $1 AND status = 'IN_FLIGHT'`,
    [row.id, status, next, outcome.kind === "DONE" ? null : outcome.error.slice(0, 500)],
  );
  return status;
}

async function expireLeases(pool: Pool, now: Date): Promise<number> {
  const res = await pool.query(
    `UPDATE outbox SET status = 'UNKNOWN', last_error = 'lease expired before the outcome was recorded'
     WHERE status = 'IN_FLIGHT' AND available_at < $1`,
    [now],
  );
  return res.rowCount ?? 0;
}
