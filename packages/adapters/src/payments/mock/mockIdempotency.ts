// Stripe-style idempotency for the mock: keys are scoped per account (Stripe-Account) and per operation; the same
// key with the same params replays the first result, the same key with different params fails as UNKNOWN_OUTCOME
// (Stripe: idempotency_error). Only successful results are saved, so a refused call can be retried with its key.
// https://docs.stripe.com/api/idempotent_requests
import { createHash } from "node:crypto";
import { mockError, type MockPaymentsState } from "./mockState.ts";

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, stable(v)]));
  }
  return value;
}

/** SHA-256 of the canonical params: the store never holds request values (they can include a customer email). */
export function fingerprint(params: unknown): string {
  return createHash("sha256").update(JSON.stringify(stable(params)), "utf8").digest("hex");
}

export function withIdempotency<T>(
  state: MockPaymentsState, scope: string, idempotencyKey: string, params: unknown, run: () => T,
): T {
  if (idempotencyKey.length === 0 || idempotencyKey.length > 255) throw mockError("INVALID_REQUEST", "Idempotency key must be 1–255 characters");
  const key = `${scope}|${idempotencyKey}`;
  const print = fingerprint(params);
  const seen = state.idempotency[key];
  if (seen) {
    if (seen.fingerprint !== print) throw mockError("UNKNOWN_OUTCOME", "Idempotency key reused with different parameters", "idempotency_error"); // as mapErrors maps Stripe's
    return seen.result as T;
  }
  const result = run();
  state.idempotency[key] = { fingerprint: print, result };
  return result;
}
