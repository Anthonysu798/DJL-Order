// Outbox dispatcher (runs in the worker as app_system). At-least-once delivery with a lease:
// claim one → call its handler → settle, so a lease covers one call and a second worker never takes a row that only waits
// in line. A crash mid-call leaves the row IN_FLIGHT until the lease passes. What acts at a provider is then marked UNKNOWN
// for reconciliation, never re-sent blind (AGENTS §5); everything else simply runs again (onceOnly.ts).
import type { Pool } from "pg";
import type { Logger } from "@maple/observability";
import type { OutboxTopic } from "./enqueueEffect.ts";
import { MOST_TRIES, mayRunAgain, onceOnlyTopics, triesFor } from "./onceOnly.ts";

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
  /** The time as the batch goes on, so each lease starts when its call does. Left out: `now` for all. */
  readonly clock?: () => Date;
  readonly logger: Logger;
  readonly batchSize?: number;
  readonly leaseMs?: number;
  readonly maxAttempts?: number;
}

const LEASE_EXPIRED = "lease expired before the outcome was recorded";

export interface DispatchReport { claimed: number; done: number; retried: number; unknown: number; dead: number; expiredLeases: number }

export function backoffMs(attempts: number): number {
  return Math.min(1_000 * 2 ** Math.max(0, attempts - 1), 15 * 60_000);
}

export async function dispatchOnce(opts: DispatchOptions): Promise<DispatchReport> {
  const report: DispatchReport = { claimed: 0, done: 0, retried: 0, unknown: 0, dead: 0, expiredLeases: 0 };
  const time = opts.clock ?? (() => opts.now);
  report.expiredLeases = await expireLeases(opts.pool, opts.now);
  while (report.claimed < (opts.batchSize ?? 20)) {
    const row = await claim(opts.pool, opts.now, time(), opts.leaseMs ?? 60_000);
    if (!row) break;
    report.claimed++;
    const outcome = await runHandler(opts, row);
    const settled = await settle(opts.pool, row, outcome, time(), opts.maxAttempts ?? triesFor(row.topic));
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
    // A handler that throws did not say whether the provider acted: unknown where that matters, tried again where it doesn't.
    opts.logger.error("outbox.handler_threw", { outbox_id: row.id, topic: row.topic, err: error });
    return { kind: mayRunAgain(row.topic) ? "RETRY" : "UNKNOWN", error: error instanceof Error ? error.name : "thrown" };
  }
}

/** `due`: rows waiting since before the batch began. A row put back by this batch waits for the next one. */
async function claim(pool: Pool, due: Date, now: Date, leaseMs: number): Promise<OutboxRow | null> {
  const res = await pool.query<{ id: string; topic: OutboxTopic; aggregate_id: string; effect_key: string; payload: Record<string, unknown>; attempts: number }>(
    `UPDATE outbox SET status = 'IN_FLIGHT', attempts = attempts + 1, available_at = $2::timestamptz + make_interval(secs => $3::double precision / 1000)
     WHERE id IN (SELECT id FROM outbox WHERE status = 'PENDING' AND available_at <= $1 ORDER BY available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED)
     RETURNING id, topic, aggregate_id, effect_key, payload, attempts`,
    [due, now, leaseMs],
  );
  const r = res.rows[0];
  return r ? { id: String(r.id), topic: r.topic, aggregateId: r.aggregate_id, effectKey: r.effect_key, payload: r.payload, attempts: r.attempts } : null;
}

async function settle(pool: Pool, row: OutboxRow, outcome: Outcome, now: Date, maxAttempts: number): Promise<"DONE" | "PENDING" | "UNKNOWN" | "DEAD"> {
  let status: "DONE" | "PENDING" | "UNKNOWN" | "DEAD" = outcome.kind === "RETRY" ? "PENDING" : outcome.kind;
  if (status === "PENDING" && row.attempts >= maxAttempts) status = "DEAD";
  const next = status === "PENDING" ? new Date(now.getTime() + backoffMs(row.attempts)) : now;
  // `attempts` says it is still this call's row. A call that outlived its lease knows the answer all the same, so it may
  // replace the UNKNOWN another worker wrote meanwhile.
  await pool.query(
    `UPDATE outbox SET status = $2, available_at = $3, last_error = $4
     WHERE id = $1 AND attempts = $5 AND (status = 'IN_FLIGHT' OR (status = 'UNKNOWN' AND last_error = $6))`,
    [row.id, status, next, outcome.kind === "DONE" ? null : outcome.error.slice(0, 500), row.attempts, LEASE_EXPIRED],
  );
  return status;
}

async function expireLeases(pool: Pool, now: Date): Promise<number> {
  const res = await pool.query(
    // A step that takes its worker down every time has to end too, or it would take down each worker after the other for ever.
    `UPDATE outbox SET status = CASE WHEN topic = ANY ($2) THEN 'UNKNOWN' WHEN attempts >= $4 THEN 'DEAD' ELSE 'PENDING' END, last_error = $3
     WHERE status = 'IN_FLIGHT' AND available_at < $1`,
    [now, onceOnlyTopics(), LEASE_EXPIRED, MOST_TRIES],
  );
  return res.rowCount ?? 0;
}
