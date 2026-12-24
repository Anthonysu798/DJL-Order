// webhook.conflict_check: an event id we already had came in again (04 §5 step 2). Stripe resends an event with other
// counters in its body, so the raw bytes prove nothing; the four facts we act on must be the same. If they are not, nothing
// of the second one was processed and a person looks at it (S8). Read here, in the worker: the API may add to
// `inbound_webhooks` but never read it.
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { inSystemTx, openException, type SystemPaymentsDeps } from "./systemDeps.ts";

const FACTS = ["type", "account", "object_id", "livemode"] as const;
type EventFacts = Readonly<Record<(typeof FACTS)[number], string | boolean | null>>;

export async function checkWebhookConflict(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const { provider, event_id: eventId } = row.payload as { provider: string; event_id: string };
  const second = row.payload as unknown as EventFacts;
  const now = deps.clock.now();
  return inSystemTx<Outcome>(deps.pool, async (tx) => {
    const first = (await tx.query<{ payload: EventFacts }>("SELECT payload FROM inbound_webhooks WHERE provider = $1 AND provider_event_id = $2 FOR UPDATE", [provider, eventId])).rows[0]?.payload;
    if (!first) return { kind: "DEAD", error: "the first event is not here" };
    const different = FACTS.filter((f) => (first[f] ?? null) !== (second[f] ?? null));
    if (different.length === 0) return { kind: "DONE" };
    const known = await tx.query("SELECT 1 FROM order_exceptions WHERE type = 'WEBHOOK_CONFLICT' AND details->>'effect' = $1", [row.effectKey]);
    if (known.rowCount) return { kind: "DONE" };
    const store = (await tx.query<{ id: string }>(
      `SELECT s.id FROM stripe_accounts a JOIN stores s ON s.merchant_id = a.merchant_id WHERE a.account_id = ANY($1::text[]) ORDER BY s.created_at, s.id LIMIT 1`,
      [[first.account, second.account].filter((a) => a !== null)])).rows[0];
    await openException(tx, {
      orderId: null, storeId: store?.id ?? null, type: "WEBHOOK_CONFLICT", severity: "P1", slaMinutes: 60, now,
      details: { provider, event_id: eventId, different: different.join(", "), effect: row.effectKey, first_type: first.type, second_type: second.type, first_object: first.object_id, second_object: second.object_id },
    });
    deps.logger.error("webhook.conflict", { provider, event_id: eventId, different: different.join(",") });
    return { kind: "DONE" };
  });
}
