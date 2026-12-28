// EC-200: an account the person asked us to delete goes a week after its last order ended, never while something is
// unsettled (erase_blocker). First the goodbye email, because the address is gone afterwards; an hour later the details.
// The 30-day limit is the law's (PRIV-005): a request still blocked three days before it goes to the ADMINs once.
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

export const ERASE_GRACE_MS = 7 * 86_400_000;
const FAREWELL_HEAD_START_MS = 60 * 60_000;
const WARN_BEFORE_MS = 3 * 86_400_000;
const BATCH = 50;

interface Due { id: string; user_id: string; due_at: Date; farewell_at: Date | null; blocker: string | null }

export async function eraseAccounts(deps: Pick<SystemPaymentsDeps, "pool" | "clock" | "logger">): Promise<SweepReport> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<Due>(
    `SELECT d.id, d.user_id, d.due_at, d.farewell_at, erase_blocker(d.user_id, $1) AS blocker FROM data_subject_requests d
      WHERE d.kind = 'DELETION' AND d.status NOT IN ('COMPLETED', 'REJECTED') AND d.user_id IS NOT NULL AND d.created_at <= $2 ORDER BY d.due_at LIMIT ${BATCH}`,
    [now, new Date(now.getTime() - ERASE_GRACE_MS)]);
  const report = { checked: rows.length, changed: 0, failed: 0 };
  for (const d of rows) {
    try {
      if (d.blocker) {
        if (d.due_at.getTime() - now.getTime() <= WARN_BEFORE_MS) {
          await inSystemTx(deps.pool, (tx) => enqueueEffect(tx, { topic: "admin.alert", aggregateId: d.id, effectKey: `deletion.blocked:${d.id}`,
            payload: { template: "admin.deletion_blocked", key: d.id, scope: d.due_at.toISOString().slice(0, 10) } }));
        }
      } else if (!d.farewell_at) {
        await inSystemTx(deps.pool, async (tx) => {
          const mine = await tx.query("UPDATE data_subject_requests SET status = 'IN_PROGRESS', farewell_at = $2 WHERE id = $1 AND farewell_at IS NULL", [d.id, now]);
          if (mine.rowCount) await enqueueEffect(tx, { topic: "account.farewell", aggregateId: d.id, effectKey: `account.farewell:${d.id}`, payload: { request_id: d.id } });
        });
        report.changed++;
      } else if (now.getTime() - d.farewell_at.getTime() >= FAREWELL_HEAD_START_MS) {
        await inSystemTx(deps.pool, async (tx) => {
          await tx.query("DELETE FROM waitlist_entries w USING users u WHERE u.id = $1 AND w.email_hash = u.email_hash", [d.user_id]); // before the hash is gone
          await tx.query("SELECT erase_person($1, $2)", [d.id, now]); // checks everything again under a lock
          // Every order ended a week ago (erase_blocker), so nobody needs the way to their door any more (0074 allows this one change).
          await tx.query("UPDATE quotes SET address_snapshot_enc = NULL, address_masked_at = $2 WHERE address_masked_at IS NULL AND address_snapshot_enc IS NOT NULL AND cart_id IN (SELECT id FROM carts WHERE user_id = $1)", [d.user_id, now]);
          await tx.query("DELETE FROM passkeys WHERE user_id = $1", [d.user_id]);
          await tx.query("DELETE FROM support_photos p USING support_cases c LEFT JOIN orders o ON o.id = c.order_id WHERE p.case_id = c.id AND (c.user_id = $1 OR o.user_id = $1)", [d.user_id]);
          await tx.query("INSERT INTO audit_log (occurred_at, actor_kind, actor_id, action, target_kind, target_id, reason, request_id) VALUES ($1, 'SYSTEM', NULL, 'user.erased', 'user', $2, 'Asked by the person', $3)",
            [now, d.user_id, `deletion:${d.id}`]);
        });
        report.changed++;
      }
    } catch (error) {
      report.failed++;
      deps.logger.error("account.erase_failed", { request_id: d.id, err: error });
    }
  }
  return report;
}
