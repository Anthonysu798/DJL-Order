// EC-074: counts calls to the payment provider and closes new checkouts while it is down. Captures, voids and refunds
// keep going through the retry queue; only starting a new payment stops (ADM-009).
import type { PaymentsAdapter } from "@maple/adapters";
import type { Pool } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { asProviderError, inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

/** Too few calls say nothing: one timeout at 3 a.m. is not an outage. */
const MIN_CALLS = 10;
const FAILED_PERCENT = 20;
const WINDOW_MINUTES = 2;

type Note = (failed: boolean) => void;

/**
 * Only an unanswered call or a 5xx means the provider is in trouble; a declined card is a normal answer. So is "this key
 * is already in use": anyone can cause that by pressing Pay many times at once, and it must never close every checkout.
 */
function isOutage(error: unknown): boolean {
  const e = asProviderError(error);
  return e?.kind === "UNKNOWN_OUTCOME" && e.providerCode !== "idempotency_error";
}

export function countingCalls<T extends object>(target: T, note: Note): T {
  return new Proxy(target, {
    get(obj, key) {
      const value: unknown = Reflect.get(obj, key, obj);
      if (typeof value !== "function") return value;
      return (...args: unknown[]): unknown => {
        const result: unknown = Reflect.apply(value, obj, args);
        if (!(result instanceof Promise)) return result;
        return result.then((v: unknown) => { note(false); return v; }, (e: unknown) => { note(isOutage(e)); throw e; });
      };
    },
  });
}

/** Counting never slows a payment down or fails it: a lost count is fine. */
export function countedPayments(adapter: PaymentsAdapter, pool: Pool): PaymentsAdapter {
  return countingCalls(adapter, (failed) => {
    pool.query("SELECT provider_call_note($1, $2)", [adapter.provider, failed]).catch(() => undefined);
  });
}

export async function stopCheckoutsWhenDown(deps: SystemPaymentsDeps): Promise<SweepReport> {
  const now = deps.clock.now();
  const none = { checked: 1, changed: 0, failed: 0 };
  const { rows } = await deps.pool.query<{ ok: number; failed: number; minutes: number }>(
    `SELECT COALESCE(sum(ok), 0)::int AS ok, COALESCE(sum(failed), 0)::int AS failed,
       count(*) FILTER (WHERE failed * 100 > $3::int * (ok + failed))::int AS minutes
     FROM provider_minutes WHERE provider = $1 AND minute >= date_trunc('minute', $2::timestamptz) - make_interval(mins => $4::int) AND minute < date_trunc('minute', $2::timestamptz)`,
    [deps.payments.provider, now, FAILED_PERCENT, WINDOW_MINUTES]);
  await deps.pool.query("DELETE FROM provider_minutes WHERE minute < $1::timestamptz - interval '1 day'", [now]);
  const s = rows[0];
  if (!s || s.minutes < WINDOW_MINUTES || s.ok + s.failed < MIN_CALLS) return none;
  const changed = await inSystemTx(deps.pool, async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["capability:payments.new_checkouts"]);
    const off = await tx.query(
      `UPDATE capabilities SET enabled = false, reason = $1, changed_by = NULL, changed_at = $2
       WHERE key = 'payments.new_checkouts' AND scope_kind = 'GLOBAL' AND enabled`,
      [`Turned off by DJL Order: ${s.failed} of ${s.ok + s.failed} payment calls failed in ${WINDOW_MINUTES} minutes`, now]);
    if (off.rowCount === 0) return 0;
    await tx.query(
      `INSERT INTO audit_log (actor_kind, actor_id, action, target_kind, target_id, before, after, reason, request_id, occurred_at)
       VALUES ('SYSTEM', NULL, 'capability.set', 'capability', 'payments.new_checkouts', '{"enabled":true}', '{"enabled":false}', 'EC-074 payment provider outage', 'worker', $1)`, [now]);
    await enqueueEffect(tx, { topic: "admin.alert", aggregateId: "00000000-0000-0000-0000-000000000000", effectKey: `payments-down:${now.getTime()}`, availableAt: now,
      payload: { template: "admin.payments_down", key: "payments.new_checkouts", scope: `${s.failed}/${s.ok + s.failed}` } });
    return 1;
  });
  if (changed) deps.logger.error("payments.provider_down", { failed: s.failed, ok: s.ok });
  return { checked: 1, changed, failed: 0 };
}
