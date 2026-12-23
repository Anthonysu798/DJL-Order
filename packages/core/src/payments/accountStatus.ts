// Connected-account readiness (04 §2, scenario 14). Thin v2 events say "something changed"; we read the account and store
// card_payments status. Not active → every LIVE store of that merchant pauses with PAYMENTS_RESTRICTED; back to active →
// only stores we paused for that reason resume. Open orders keep their authorizations and still capture (04 §9).
import type { CardPaymentsStatus } from "@maple/adapters";
import { inSystemTx, type SystemPaymentsDeps } from "./systemDeps.ts";

type StoredStatus = "active" | "pending" | "inactive" | "restricted";

function stored(status: CardPaymentsStatus): StoredStatus {
  return status === "none" ? "inactive" : status;
}

export async function refreshAccountStatus(deps: SystemPaymentsDeps, accountId: string): Promise<StoredStatus | null> {
  const readiness = await deps.payments.accountReadiness(accountId);
  const status = stored(readiness.cardPayments);
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ merchant_id: string }>(
      `UPDATE stripe_accounts SET card_payments_status = $2, requirements_due = $3, readiness_checked_at = $4, updated_at = $4
       WHERE account_id = $1 RETURNING merchant_id`, [accountId, status, JSON.stringify(readiness.requirementsDue), now]);
    const merchantId = rows[0]?.merchant_id;
    if (!merchantId) return null; // an account we don't know: ignore (logged by the caller)
    if (status !== "active") {
      await tx.query(
        "UPDATE stores SET status = 'PAUSED', pause_reason = 'PAYMENTS_RESTRICTED', paused_until = NULL, version = version + 1 WHERE merchant_id = $1 AND (status = 'LIVE' OR (status = 'PAUSED' AND paused_until IS NOT NULL AND pause_reason IN ('MANUAL','MISSED_ORDERS')))", // a short pause would end by itself and reopen the store
        [merchantId]);
    } else {
      await tx.query(
        "UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE merchant_id = $1 AND status = 'PAUSED' AND pause_reason = 'PAYMENTS_RESTRICTED'",
        [merchantId]);
    }
    return status;
  });
}
