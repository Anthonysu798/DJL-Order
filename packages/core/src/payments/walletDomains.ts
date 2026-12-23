// 04 §2, OPS-R13: Apple Pay and Google Pay show on our checkout only if its domain is registered on each restaurant's own
// account, because the charge is made there. Runs hourly until the provider says Apple Pay is active.
// https://docs.stripe.com/payments/payment-methods/pmd-registration
import { inSystemTx, type SystemPaymentsDeps } from "./systemDeps.ts";
import type { SweepReport } from "./reconcile.ts";

const BATCH = 20;

export async function registerWalletDomains(deps: SystemPaymentsDeps, webOrigin: string): Promise<SweepReport> {
  const origin = new URL(webOrigin);
  if (origin.protocol !== "https:") return { checked: 0, changed: 0, failed: 0 }; // local development: wallets need https
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<{ merchant_id: string; account_id: string }>(
    `SELECT merchant_id, account_id FROM stripe_accounts WHERE NOT apple_pay_domain_registered AND provider = $1 ORDER BY updated_at LIMIT ${BATCH}`, [deps.payments.provider]);
  const report = { checked: rows.length, changed: 0, failed: 0 };
  for (const a of rows) {
    let enabled = false;
    try {
      // A new key each hour: the same one would replay the last answer instead of looking again.
      enabled = (await deps.payments.registerPaymentMethodDomain(a.account_id, origin.hostname, `pmd:${a.account_id}:${origin.hostname}:${now.toISOString().slice(0, 13)}`)).enabled;
    } catch (error) {
      report.failed++;
      deps.logger.error("wallets.register_failed", { merchant_id: a.merchant_id, err: error });
    }
    // Always moves updated_at, so one account that keeps failing never blocks the others.
    await inSystemTx(deps.pool, (tx) => tx.query("UPDATE stripe_accounts SET apple_pay_domain_registered = $2, updated_at = $3 WHERE merchant_id = $1", [a.merchant_id, enabled, now]));
    if (enabled) report.changed++;
  }
  return report;
}
