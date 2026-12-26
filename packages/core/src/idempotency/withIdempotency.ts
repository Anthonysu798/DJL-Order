// Idempotent writes (specs/00 §5 step 4). Runs inside the caller's transaction, so the key row commits or rolls
// back together with the write: a failed request is not remembered and may be retried with the same key.
// Concurrent requests with the same key serialize on the primary key; the second sees the first's stored response.
// A write that can't share one transaction with its key (the staff console, admin/writeOnce.ts) takes the three steps
// apart: claim and commit, do the work, then store the answer or give the key back.
import { createHash } from "node:crypto";
import { AppError } from "@maple/contracts";
import { canonicalJson } from "@maple/domain";
import type { ClientBase } from "pg";

export const IDEMPOTENCY_TTL_MS = { DEFAULT: 24 * 3_600_000, MONEY: 30 * 24 * 3_600_000 } as const;
const KEY_SHAPE = /^[A-Za-z0-9_.:-]{8,128}$/;

export interface IdempotencyRequest {
  /** Must equal the transaction's `app.actor_key` (RLS policy on idempotency_keys). */
  readonly actorKey: string;
  readonly operation: string;
  readonly key: string;
  /** The validated request body; hashed with canonical JSON so key order does not matter. */
  readonly request: unknown;
  readonly ttlMs: number;
  readonly now: Date;
}

export interface IdempotentResult<T> {
  readonly status: number;
  readonly body: T;
  readonly replayed: boolean;
}

export function requestHash(request: unknown): Buffer {
  return createHash("sha256").update(canonicalJson(request)).digest();
}

/** The stored answer of an earlier request with this key, or null after taking the key for this one. A key whose row
 *  ran out is taken again. `holdMs` is how long the claim stands before an answer is stored (default: the whole TTL). */
export async function claimIdempotencyKey<T>(tx: ClientBase, req: IdempotencyRequest, holdMs: number = req.ttlMs): Promise<{ status: number; body: T } | null> {
  if (!KEY_SHAPE.test(req.key)) {
    throw new AppError("VALIDATION_FAILED", "Idempotency key must be 8–128 characters of letters, digits, _ . : -");
  }
  const hash = requestHash(req.request);
  const expiresAt = new Date(req.now.getTime() + holdMs);
  const claimed = await tx.query(
    `INSERT INTO idempotency_keys (actor_key, operation, key, request_hash, status, expires_at)
     VALUES ($1, $2, $3, $4, 'IN_PROGRESS', $5) ON CONFLICT DO NOTHING`,
    [req.actorKey, req.operation, req.key, hash, expiresAt],
  );
  if (claimed.rowCount !== 0) return null;
  const existing = await tx.query<{ request_hash: Buffer; status: string; response: T; http_status: number; expires_at: Date }>(
    `SELECT request_hash, status, response, http_status, expires_at FROM idempotency_keys
     WHERE actor_key = $1 AND operation = $2 AND key = $3 FOR UPDATE`,
    [req.actorKey, req.operation, req.key],
  );
  const row = existing.rows[0];
  if (!row) throw new AppError("IDEMPOTENCY_CONFLICT", "Idempotency key is in use"); // RLS hides another actor's row
  if (row.expires_at.getTime() > req.now.getTime()) {
    if (!row.request_hash.equals(hash)) {
      throw new AppError("IDEMPOTENCY_CONFLICT", "This idempotency key was already used with a different request");
    }
    if (row.status === "COMPLETED") return { status: row.http_status, body: row.response };
    throw new AppError("IDEMPOTENCY_CONFLICT", "A request with this idempotency key is still in progress", { reason: "IN_PROGRESS" });
  }
  await tx.query(
    `UPDATE idempotency_keys SET request_hash = $4, status = 'IN_PROGRESS', response = NULL, http_status = NULL, expires_at = $5
     WHERE actor_key = $1 AND operation = $2 AND key = $3`,
    [req.actorKey, req.operation, req.key, hash, expiresAt],
  );
  return null;
}

/** Stores the answer under a claimed key. The row lives for the request's TTL from `req.now`. A claim that lapsed and was
 *  taken by other words meanwhile is not this request's to answer. */
export async function completeIdempotencyKey(tx: ClientBase, req: IdempotencyRequest, result: { status: number; body: unknown }): Promise<void> {
  await tx.query(
    `UPDATE idempotency_keys SET status = 'COMPLETED', response = $4, http_status = $5, expires_at = $6
     WHERE actor_key = $1 AND operation = $2 AND key = $3 AND request_hash = $7`,
    [req.actorKey, req.operation, req.key, JSON.stringify(result.body), result.status, new Date(req.now.getTime() + req.ttlMs), requestHash(req.request)],
  );
}

/** Gives a claimed key back after a request that changed nothing, so the same key may try again. Only this request's
 *  own unanswered claim goes: a stored answer, or a claim for other words, stays. */
export async function releaseIdempotencyKey(tx: ClientBase, req: IdempotencyRequest): Promise<void> {
  await tx.query(
    "DELETE FROM idempotency_keys WHERE actor_key = $1 AND operation = $2 AND key = $3 AND status = 'IN_PROGRESS' AND request_hash = $4",
    [req.actorKey, req.operation, req.key, requestHash(req.request)],
  );
}

export async function withIdempotency<T>(
  tx: ClientBase,
  req: IdempotencyRequest,
  run: () => Promise<{ status: number; body: T }>,
): Promise<IdempotentResult<T>> {
  const stored = await claimIdempotencyKey<T>(tx, req);
  if (stored) return { ...stored, replayed: true };
  const result = await run();
  await completeIdempotencyKey(tx, req, result);
  return { ...result, replayed: false };
}
