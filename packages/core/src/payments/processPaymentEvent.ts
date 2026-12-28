// Outbox handler for `webhook.process` (04 §5). Routes a recorded event to its processor; marks the inbound row processed.
// Provider errors that mean "try again" retry; an unknown outcome on a write (e.g. the mismatch cancel) stays UNKNOWN.
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { accountDisconnected, refreshAccountStatus } from "./accountStatus.ts";
import { onAuthorized, type AuthorizedDeps } from "./onAuthorized.ts";
import { settlePendingRefunds } from "./pendingRefunds.ts";
import { disputeWithoutOrder, onDispute, onIntentSettled, onPaymentFailed, onSessionExpired } from "./paymentEvents.ts";
import { asProviderError } from "./providerError.ts";

/** A dispute whose order we don't know yet is looked at again for about two minutes; then a person gets it. */
const DISPUTE_TRIES = 8;

interface EventPayload { provider: string; event_id: string; event_type: string; account: string | null; object_id: string | null }

/** "WAIT": the worker has not written down yet which payment is the chat's; look at this event again in a moment. */
async function route(deps: AuthorizedDeps, e: EventPayload, row: OutboxRow): Promise<"WAIT" | undefined> {
  const account = e.account;
  const id = e.object_id;
  if (e.provider === "stripe_v2") {
    // Events about a part of an account (a capability, a person, a bank account) name that part, not the account. Our
    // destination doesn't ask for those; if one arrives anyway there is nothing to look up, and it must not fail.
    if (id?.startsWith("acct_")) await refreshAccountStatus(deps, id);
    else deps.logger.info("payments.event_ignored", { event_type: e.event_type });
    return;
  }
  if (!account || !id) return; // platform-scope events carry nothing we act on
  switch (e.event_type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = await deps.payments.retrieveCheckoutSession(id, account);
      if (session.paymentIntentId && await onAuthorized(deps, session.paymentIntentId, account) === "WAIT") return "WAIT";
      return;
    }
    case "payment_intent.amount_capturable_updated": return await onAuthorized(deps, id, account) === "WAIT" ? "WAIT" : undefined;
    case "checkout.session.expired": await onSessionExpired(deps, id, account); return;
    case "payment_intent.payment_failed": await onPaymentFailed(deps, id, account); return;
    case "payment_intent.succeeded":
    case "payment_intent.canceled": await onIntentSettled(deps, id, account); return;
    case "charge.dispute.created":
    case "charge.dispute.updated":
    case "charge.dispute.closed": {
      const d = await deps.payments.retrieveDispute(id, account);
      if (await onDispute(deps, d.id, d.paymentIntentId, account, d) === "RECORDED") return;
      if (row.attempts < DISPUTE_TRIES) return "WAIT";
      await disputeWithoutOrder(deps, { disputeId: d.id, paymentIntentId: d.paymentIntentId, accountId: account, status: d.status });
      return;
    }
    // The event names a refund; ours are found by our own number, so every open one of this restaurant is looked at (04 §7).
    case "refund.updated":
    case "refund.failed":
    case "charge.refund.updated": await settlePendingRefunds(deps, account); return;
    case "account.application.deauthorized": await accountDisconnected(deps, account); return;
    default:
      deps.logger.info("payments.event_ignored", { event_type: e.event_type });
  }
}

export async function processPaymentEvent(deps: AuthorizedDeps, row: OutboxRow): Promise<Outcome> {
  const e = row.payload as unknown as EventPayload;
  try {
    if (await route(deps, e, row) === "WAIT") return { kind: "RETRY", error: "WAITING_FOR_THE_PAYMENT" };
  } catch (error) {
    const provider = asProviderError(error);
    if (provider && (provider.kind === "RATE_LIMITED" || provider.kind === "UNKNOWN_OUTCOME")) return { kind: "RETRY", error: provider.kind };
    if (provider) return { kind: "DEAD", error: `${provider.kind}:${provider.providerCode ?? ""}` };
    throw error;
  }
  await deps.pool.query(
    "UPDATE inbound_webhooks SET processed_at = $3 WHERE provider = $1 AND provider_event_id = $2", [e.provider, e.event_id, deps.clock.now()]);
  return { kind: "DONE" };
}
