// Invariant sweep (specs/12 §4, 13 alerts): every 15 min the worker re-runs the invariant SQL and logs each violation
// as an error (ids only) for on-call. It never repairs: a violation means a bug to investigate, not data to patch.
import { alertDutyOfInvariants, checkInvariants } from "@maple/core";
import type { Logger } from "@maple/observability";
import type { Pool } from "pg";
import type { Job } from "../schedule.ts";

export interface InvariantDeps { readonly pool: Pool; readonly logger: Logger; readonly clock: { now(): Date } }

/** Runs the checks once and logs violations; returns how many invariants failed. */
export async function runInvariants(deps: InvariantDeps): Promise<number> {
  const violations = await checkInvariants(deps.pool, deps.clock.now());
  for (const v of violations) deps.logger.error("invariant.violated", { invariant: v.id, description: v.description, count: v.count, sample: v.sample });
  if (violations.length > 0) await alertDutyOfInvariants(deps, violations).catch((err: unknown) => deps.logger.error("duty.alert_failed", { err }));
  return violations.length;
}

export function invariantJob(deps: InvariantDeps): Job {
  return { name: "invariants.check", everyMs: 900_000, run: async () => { await runInvariants(deps); } };
}
