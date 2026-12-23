// Shared fixed-window rate limits on Postgres (migrations 0019–0020, specs/06 §10). The database clock sets windows. One statement per hit through the
// narrow `rate_limit_hit` function; no transaction, no RLS context needed (the function sees only the counter).
// Fail closed: if the counter cannot be read the hit is refused with a short wait, because the request would need the
// same database a moment later anyway (AGENTS §5: safer for money).
import type { Pool } from "pg";

export interface SharedLimit {
  readonly name: string;
  readonly max: number;
  readonly windowMs: number;
}

export interface SharedLimiterDeps {
  readonly pool: Pool;
  readonly onError?: (error: unknown) => void;
}

export const FAIL_CLOSED_RETRY_S = 5;

/** Counts one hit for `<limit>:<subject>`; returns null when allowed, else the seconds until the window resets. */
export async function hitSharedLimit(deps: SharedLimiterDeps, limit: SharedLimit, subject: string): Promise<number | null> {
  try {
    const { rows } = await deps.pool.query<{ retry: number | null }>(
      "SELECT rate_limit_hit($1, $2, $3) AS retry", [`${limit.name}:${subject}`.slice(0, 200), limit.max, limit.windowMs]);
    return rows[0]?.retry ?? null;
  } catch (error) {
    deps.onError?.(error);
    return FAIL_CLOSED_RETRY_S;
  }
}

/** Worker cleanup: windows older than a day. Returns how many were dropped. */
export async function sweepSharedLimits(pool: Pool): Promise<number> {
  const { rows } = await pool.query<{ n: number }>("SELECT rate_limit_sweep() AS n");
  return rows[0]?.n ?? 0;
}
