// Intake of a till's event, by the api as app_rw, after the signature was checked on the raw body (04 §5 steps 1–3). Only
// ids and the type are kept; the worker asks the provider before it acts (posEvents.ts). The same event id again is a
// no-op, and the worker compares the two: the same id about something else is a case for staff (S8).
import { createHash } from "node:crypto";
import { withActor } from "@maple/db";
import type { Pool } from "pg";
import { enqueueEffect } from "../outbox/index.ts";

export interface InboundPosEvent {
  readonly provider: "square" | "deliverect";
  readonly eventId: string;
  readonly type: string;
  readonly account: string | null;
  readonly objectId: string | null;
  readonly livemode: boolean;
  readonly rawBody: Uint8Array;
  /** What the worker needs and can't ask for, already checked and cut down (Deliverect only sends). Never a person's data. */
  readonly extra?: Readonly<Record<string, unknown>>;
}

const NIL_AGGREGATE = "00000000-0000-0000-0000-000000000000";

export async function recordPosWebhook(pool: Pool, e: InboundPosEvent, now: Date): Promise<boolean> {
  return withActor(pool, { kind: "anonymous", actorKey: `webhook:${e.provider}` }, async (tx) => {
    const facts = { type: e.type, account: e.account, object_id: e.objectId, livemode: e.livemode };
    await tx.query("SAVEPOINT record_webhook");
    try {
      await tx.query(
        `INSERT INTO inbound_webhooks (provider, provider_event_id, account_ref, received_at, signature_valid, payload_sha256, payload) VALUES ($1, $2, $3, $4, true, $5, $6)`,
        [e.provider, e.eventId, e.account, now, createHash("sha256").update(e.rawBody).digest(), JSON.stringify({ ...e.extra, ...facts })]);
      await tx.query("RELEASE SAVEPOINT record_webhook");
      return true;
    } catch (error) {
      await tx.query("ROLLBACK TO SAVEPOINT record_webhook");
      if ((error as { code?: string }).code !== "23505") throw error;
      const print = createHash("sha256").update(JSON.stringify(facts)).digest("hex").slice(0, 16); // resends repeat it: one check each
      await enqueueEffect(tx, {
        topic: "webhook.conflict_check", aggregateId: NIL_AGGREGATE, effectKey: `webhook-check:${e.provider}:${e.eventId}:${print}`,
        payload: { provider: e.provider, event_id: e.eventId, ...facts }, availableAt: now,
      });
      return false;
    }
  });
}
