// The daily check that the books of credits add up (M11 §4.4 "a bug on our side"). It repairs nothing: any difference opens a
// staff case and switches earning off, so a mistake can't go on giving money away while somebody looks for it. Spending
// stays on; what people have was already paid for.
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx, openException, type SweepReport } from "../payments/index.ts";
import { NO_LONGER_EARNED } from "./debt.ts";
import type { GrowthJobDeps } from "./growthDeps.ts";

/** Each query names what doesn't add up. Ids only. */
const CHECKS: Readonly<Record<string, string>> = {
  PERSON_BALANCE: `SELECT a.user_id::text AS id FROM credit_accounts a LEFT JOIN credit_entries e ON e.user_id = a.user_id GROUP BY a.user_id
    HAVING a.available_cents <> COALESCE(sum(e.available_delta_cents), 0) OR a.reserved_cents <> COALESCE(sum(e.reserved_delta_cents), 0)`,
  RESERVED_WITHOUT_PAYMENT: `SELECT c.checkout_id::text AS id FROM order_credits c JOIN checkouts k ON k.id = c.checkout_id LEFT JOIN orders o ON o.id = c.order_id
    WHERE c.status = 'RESERVED' AND (CASE WHEN o.id IS NULL THEN k.status <> 'AWAITING_PAYMENT' ELSE o.payment_status IN ('CAPTURED','VOIDED','CAPTURE_FAILED') END)`,
  RESERVED_SUM: `SELECT a.user_id::text AS id FROM credit_accounts a WHERE a.reserved_cents <> COALESCE((SELECT sum(c.reserved_cents) FROM order_credits c WHERE c.user_id = a.user_id AND c.status = 'RESERVED'), 0)`,
  CHARGED_NOT_SPENT: `SELECT o.id::text AS id FROM orders o LEFT JOIN order_credits c ON c.order_id = o.id WHERE o.credit_cents > 0 AND o.payment_status = 'CAPTURED'
    AND (c.status IS NULL OR c.status NOT IN ('SPENT','RETURNED','ENDED') OR c.spent_cents <> o.credit_cents)`,
  DEBT: `SELECT a.user_id::text AS id FROM credit_accounts a LEFT JOIN credit_entries e ON e.user_id = a.user_id AND e.kind = 'EARN' AND ${NO_LONGER_EARNED} GROUP BY a.user_id, a.debt_cents
    HAVING a.debt_cents <> COALESCE(sum(e.available_delta_cents), 0) - COALESCE((SELECT -sum(c.available_delta_cents) FROM credit_entries c WHERE c.user_id = a.user_id AND c.kind = 'CANCEL' AND c.source IN ('REFERRAL_INVITER','REFERRAL_FRIEND','REWARD')), 0)`,
  STORE_BALANCE: `SELECT a.store_id::text AS id FROM store_credit_accounts a LEFT JOIN store_credit_entries e ON e.store_id = a.store_id GROUP BY a.store_id HAVING a.owed_cents <> COALESCE(sum(e.delta_cents), 0)`,
  OWED_PER_ORDER: `SELECT c.order_id::text AS id FROM order_credits c LEFT JOIN store_credit_entries e ON e.order_id = c.order_id AND e.kind IN ('OWED','OWED_UNDONE')
    WHERE c.order_id IS NOT NULL GROUP BY c.order_id, c.owed_cents, c.spent_cents HAVING COALESCE(sum(e.delta_cents) FILTER (WHERE e.effect_key = 'owed:' || c.order_id), 0) <> c.owed_cents
      OR COALESCE(-sum(e.delta_cents) FILTER (WHERE e.kind = 'OWED_UNDONE'), 0) > c.spent_cents OR COALESCE(sum(e.delta_cents), 0) > c.spent_cents`,
  MONTH_USED: `SELECT m.month::text AS id FROM growth_budget_months m WHERE m.used_cents <> COALESCE((SELECT sum(2 * t.referral_each_cents) FROM referrals r JOIN growth_terms t ON t.id = r.terms_id WHERE r.budget_month = m.month), 0)
    + COALESCE((SELECT sum(w.amount_cents) FROM rewards w WHERE w.budget_month = m.month AND w.status = 'PAID'), 0)`,
  EARNED_WITHOUT_REASON: `SELECT e.id::text AS id FROM credit_entries e WHERE e.kind = 'EARN' AND e.source <> 'STAFF' AND NOT EXISTS (
      SELECT 1 FROM referrals r WHERE r.id = e.source_id AND r.status IN ('PAID','REVERSED') AND e.user_id = CASE e.source WHEN 'REFERRAL_INVITER' THEN r.inviter_id WHEN 'REFERRAL_FRIEND' THEN r.friend_id END
      UNION ALL SELECT 1 FROM rewards w WHERE e.source = 'REWARD' AND w.id = e.source_id AND w.status = 'PAID' AND w.user_id = e.user_id AND w.amount_cents = e.available_delta_cents)`,
};
export const CREDIT_CHECKS: readonly string[] = Object.keys(CHECKS);

export interface CreditProblem { readonly check: string; readonly count: number; readonly sample: readonly string[] }

export async function findCreditProblems(tx: PoolClient): Promise<CreditProblem[]> {
  const found: CreditProblem[] = [];
  for (const [check, sql] of Object.entries(CHECKS)) {
    const { rows } = await tx.query<{ id: string }>(`SELECT id FROM (${sql}) v LIMIT 51`);
    if (rows.length > 0) found.push({ check, count: rows.length, sample: rows.slice(0, 5).map((r) => r.id) });
  }
  return found;
}

async function stopEarning(tx: PoolClient, why: string, now: Date): Promise<void> {
  await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["capability:growth.earn"]);
  const off = await tx.query("UPDATE capabilities SET enabled = false, reason = $1, changed_by = NULL, changed_at = $2 WHERE key = 'growth.earn' AND scope_kind = 'GLOBAL' AND enabled RETURNING id", [why, now]);
  if (!off.rows[0]) return;
  await tx.query(
    `INSERT INTO audit_log (actor_kind, actor_id, action, target_kind, target_id, before, after, reason, request_id, occurred_at)
     VALUES ('SYSTEM', NULL, 'capability.set', 'capability', 'growth.earn', '{"enabled":true}', '{"enabled":false}', $1, 'worker', $2)`, [why, now]);
  await enqueueEffect(tx, { topic: "admin.alert", aggregateId: (off.rows[0] as { id: string }).id, effectKey: `capability:growth.earn:GLOBAL:*:${now.getTime()}`, availableAt: now,
    payload: { template: "admin.switch_off", key: "growth.earn", scope: "GLOBAL" } });
}

/** One repeatable-read moment, so an order being paid right now never looks like a mistake. */
export async function checkCredits(deps: GrowthJobDeps): Promise<SweepReport> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    const problems = await findCreditProblems(tx);
    for (const p of problems) {
      deps.logger.error("credits.mismatch", { ...p });
      const open = await tx.query("SELECT 1 FROM order_exceptions WHERE type = 'CREDIT_MISMATCH' AND status <> 'RESOLVED' AND details->>'check' = $1", [p.check]);
      if (!open.rowCount) await openException(tx, { orderId: null, storeId: null, type: "CREDIT_MISMATCH", severity: "P1", slaMinutes: 24 * 60, details: { ...p }, now });
    }
    if (problems.length > 0) await stopEarning(tx, `Daily credit check: ${problems.map((p) => p.check).join(", ")}`.slice(0, 200), now);
    return { checked: CREDIT_CHECKS.length, changed: problems.length, failed: 0 };
  });
}
