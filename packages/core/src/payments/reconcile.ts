// Scheduled sweeps (04 §5 step 6, CART-011, scenario 7). Webhooks are the fast path; these reads make the system
// converge when one is lost or late. Each sweep is bounded and idempotent, so overlapping runs are harmless.
import { MINUTE_MS } from "@maple/domain";
import { onAuthorized, type AuthorizedDeps } from "./onAuthorized.ts";
import { onSessionExpired } from "./paymentEvents.ts";
import { asProviderError } from "./providerError.ts";
import { inSystemTx, type SystemPaymentsDeps } from "./systemDeps.ts";

const RECONCILE_AFTER_MS = 2 * MINUTE_MS;
/** A start with no session id this old means the create call never answered; the customer never got a client secret. */
const ORPHANED_START_MS = 10 * MINUTE_MS;

export interface SweepReport { readonly checked: number; readonly changed: number; readonly failed: number }

/** reconcile.checkouts (every 2 min): AWAITING_PAYMENT checkouts whose webhook has not arrived. Payments from a chat
 *  have their own sweep (savedCards/chargeSavedCard). */
export async function reconcileCheckouts(deps: AuthorizedDeps, limit = 50): Promise<SweepReport> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<{ id: string; session: string | null; account: string | null; started: Date | null }>(
    `SELECT id, stripe_checkout_session_id AS session, stripe_account_id AS account, payment_started_at AS started
     FROM checkouts WHERE status = 'AWAITING_PAYMENT' AND saved_attempt_id IS NULL AND payment_provider = $1 AND payment_started_at < $2
     ORDER BY payment_started_at LIMIT $3`,
    [deps.payments.provider, new Date(now.getTime() - RECONCILE_AFTER_MS), limit]);
  let changed = 0;
  let failed = 0;
  for (const c of rows) {
    try {
      if (!c.session || !c.account) {
        if (c.started && now.getTime() - c.started.getTime() > ORPHANED_START_MS) changed += await reopenOrphaned(deps, c.id);
        continue;
      }
      const session = await deps.payments.retrieveCheckoutSession(c.session, c.account);
      if (session.status === "complete" && session.paymentIntentId) {
        if ((await onAuthorized(deps, session.paymentIntentId, c.account)) === "CREATED") changed++;
      } else if (session.status === "expired") {
        await onSessionExpired(deps, c.session, c.account);
        changed++;
      }
    } catch (error) {
      if (!asProviderError(error)) throw error;
      failed++;
      deps.logger.warn("reconcile.checkout_failed", { checkout_id: c.id, kind: asProviderError(error)?.kind });
    }
  }
  return { checked: rows.length, changed, failed };
}

/** The session create timed out and never returned an id: let the customer press Pay again (a new version, new key). */
async function reopenOrphaned(deps: SystemPaymentsDeps, checkoutId: string): Promise<number> {
  return inSystemTx(deps.pool, async (tx) => {
    const res = await tx.query(
      `UPDATE checkouts SET status = 'OPEN', payment_attempt = payment_attempt + 1, version = version + 1, payment_started_at = NULL, last_payment_error = 'SESSION_NOT_CREATED'
       WHERE id = $1 AND status = 'AWAITING_PAYMENT' AND stripe_checkout_session_id IS NULL AND saved_attempt_id IS NULL`, [checkoutId]);
    return res.rowCount ?? 0;
  });
}

/** checkouts.expire (every 5 min): OPEN/SUPERSEDED checkouts past expiry end; their LOCKED cart re-opens (CART-011). */
export async function expireCheckouts(deps: SystemPaymentsDeps, limit = 200): Promise<SweepReport> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ cart_id: string }>(
      `UPDATE checkouts SET status = 'EXPIRED', version = version + 1 WHERE id IN (
         SELECT id FROM checkouts WHERE status IN ('OPEN','SUPERSEDED') AND expires_at < $1 ORDER BY expires_at LIMIT $2 FOR UPDATE SKIP LOCKED)
       RETURNING cart_id`, [now, limit]);
    for (const r of rows) {
      await tx.query("UPDATE carts SET status = 'OPEN', revision = revision + 1, updated_at = $2 WHERE id = $1 AND status = 'LOCKED'", [r.cart_id, now]);
    }
    return { checked: rows.length, changed: rows.length, failed: 0 };
  });
}

/** carts.expire (every 5 min): idle OPEN carts past expires_at become EXPIRED (guest 2 h idle / 6 h max; user 7 d). */
export async function expireCarts(deps: SystemPaymentsDeps, limit = 500): Promise<SweepReport> {
  const now = deps.clock.now();
  const res = await deps.pool.query(
    `UPDATE carts SET status = 'EXPIRED', updated_at = $1 WHERE id IN (
       SELECT id FROM carts WHERE status = 'OPEN' AND expires_at < $1 ORDER BY expires_at LIMIT $2 FOR UPDATE SKIP LOCKED)`, [now, limit]);
  return { checked: res.rowCount ?? 0, changed: res.rowCount ?? 0, failed: 0 };
}
