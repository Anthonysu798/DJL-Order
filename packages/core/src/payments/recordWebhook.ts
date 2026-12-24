// Webhook intake (04 §5 steps 1–3), run by the API as app_rw after the adapter verified the signature on the raw body.
// Dedupe by (provider, event id); store a PII-minimized copy (ids and type only); queue processing; answer 200 fast.
// The worker re-retrieves the object from the provider before acting, so the event body itself is never trusted.
import { createHash } from "node:crypto";
import { withActor } from "@maple/db";
import type { Pool } from "pg";
import { enqueueEffect } from "../outbox/index.ts";

export interface InboundPaymentEvent {
  readonly provider: "stripe" | "stripe_v2" | "mock";
  readonly eventId: string;
  readonly type: string;
  readonly account: string | null;
  readonly objectId: string | null;
  readonly livemode: boolean;
  readonly rawBody: string;
}

const NIL_AGGREGATE = "00000000-0000-0000-0000-000000000000";

/** Returns false when the event was already recorded (EC-081: duplicates are a no-op). The worker then compares the two:
 *  the same id describing something else is a case for staff (webhookConflict.ts). */
export async function recordPaymentWebhook(pool: Pool, e: InboundPaymentEvent, now: Date): Promise<boolean> {
  return withActor(pool, { kind: "anonymous", actorKey: `webhook:${e.provider}` }, async (tx) => {
    const minimized = { type: e.type, account: e.account, object_id: e.objectId, livemode: e.livemode };
    await tx.query("SAVEPOINT record_webhook");
    try {
      await tx.query(
        `INSERT INTO inbound_webhooks (provider, provider_event_id, account_ref, received_at, signature_valid, payload_sha256, payload)
         VALUES ($1, $2, $3, $4, true, $5, $6)`,
        [e.provider, e.eventId, e.account, now, createHash("sha256").update(e.rawBody, "utf8").digest(), JSON.stringify(minimized)]);
      await tx.query("RELEASE SAVEPOINT record_webhook");
    } catch (error) {
      await tx.query("ROLLBACK TO SAVEPOINT record_webhook");
      if ((error as { code?: string }).code !== "23505") throw error;
      const facts = createHash("sha256").update(JSON.stringify(minimized)).digest("hex").slice(0, 16); // resends repeat it, so one check each
      await enqueueEffect(tx, {
        topic: "webhook.conflict_check", aggregateId: NIL_AGGREGATE, effectKey: `webhook-check:${e.provider}:${e.eventId}:${facts}`,
        payload: { provider: e.provider, event_id: e.eventId, ...minimized }, availableAt: now,
      });
      return false;
    }
    await enqueueEffect(tx, {
      topic: "webhook.process", aggregateId: NIL_AGGREGATE, effectKey: `webhook:${e.provider}:${e.eventId}`,
      payload: { provider: e.provider, event_id: e.eventId, event_type: e.type, account: e.account, object_id: e.objectId },
      availableAt: now,
    });
    return true;
  });
}
