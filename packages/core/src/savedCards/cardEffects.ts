// Outbox handlers that forget cards at the provider after our own row is already gone (04 §9). Both can run twice.
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { asProviderError, type SystemPaymentsDeps } from "../payments/index.ts";

async function forget(run: () => Promise<void>): Promise<Outcome> {
  try {
    await run();
    return { kind: "DONE" };
  } catch (error) {
    const provider = asProviderError(error);
    if (!provider) throw error;
    return { kind: "RETRY", error: provider.kind };
  }
}

/** card.detach {saved_method_id} */
export async function detachRemovedCard(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const { rows } = await deps.pool.query<{ provider_method_id: string }>(
    "SELECT provider_method_id FROM payment_methods_saved WHERE id = $1 AND provider = $2 AND removed_at IS NOT NULL", [String(row.payload["saved_method_id"]), deps.payments.provider]);
  const card = rows[0];
  return card ? forget(() => deps.payments.detachCard(card.provider_method_id)) : { kind: "DONE" };
}

/** card.close_setup {setup_id}: a form left open would let someone keep trying card numbers in it. */
export const closeCardSetup = (deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> => forget(() => deps.payments.closeCardSetup(String(row.payload["setup_id"])));

/** card.forget_customer {user_id}: the account was erased (PRIV-005). */
export async function forgetCardCustomer(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const { rows } = await deps.pool.query<{ provider_customer_id: string }>(
    "SELECT provider_customer_id FROM payment_customers WHERE user_id = $1 AND provider = $2", [String(row.payload["user_id"]), deps.payments.provider]);
  for (const c of rows) {
    const done = await forget(() => deps.payments.deleteCardCustomer(c.provider_customer_id));
    if (done.kind !== "DONE") return done;
  }
  return { kind: "DONE" };
}
