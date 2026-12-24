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

/** A card this young may belong to a save that is still being written down; that save has its own tidy. */
const STILL_SAVING_MS = 5 * 60_000;

/** card.tidy {user_id}: the provider keeps a card the moment the bank accepts it. When we then could not write it down (a sixth
 *  card, a crash), the person was told it isn't saved, so it is forgotten there too. */
export async function tidyCards(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const { rows } = await deps.pool.query<{ provider_customer_id: string; known: string[] }>(
    `SELECT c.provider_customer_id, ARRAY(SELECT m.provider_method_id FROM payment_methods_saved m WHERE m.user_id = c.user_id AND m.removed_at IS NULL) AS known
       FROM payment_customers c WHERE c.user_id = $1 AND c.provider = $2`, [String(row.payload["user_id"]), deps.payments.provider]);
  const customer = rows[0];
  if (!customer) return { kind: "DONE" };
  const before = deps.clock.now().getTime() - STILL_SAVING_MS;
  return forget(async () => {
    for (const card of await deps.payments.listCards(customer.provider_customer_id)) {
      if (!customer.known.includes(card.methodId) && card.createdAt.getTime() <= before) await deps.payments.detachCard(card.methodId);
    }
  });
}
