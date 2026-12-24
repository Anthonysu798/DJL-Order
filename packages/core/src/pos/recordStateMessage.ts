// Menus, sold-out lists and busy mode from Deliverect carry no id and no time, so a copy of an old message looks like a new
// one. The same bytes again within ten minutes, with nothing different of that kind in between, are a repeat: answered, not
// acted on. "A, then B, then A" is a real change back and goes through; a copied A sent after B can't be told from it.
// Runs as app_system: the api's own login may write these rows but not read them.
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { inSystemTx } from "../payments/index.ts";

const REPEAT_WITHIN_MS = 10 * 60_000;

export interface StateMessage {
  readonly type: string;
  readonly linkId: string;
  readonly livemode: boolean;
  readonly rawBody: Uint8Array;
  /** What the worker needs, already checked and cut down. */
  readonly extra: Readonly<Record<string, unknown>>;
}

/** The row's id. Null: a repeat; nothing was written and nothing may be done. */
export async function recordStateMessage(system: Pool, m: StateMessage, now: Date): Promise<string | null> {
  const hash = createHash("sha256").update(m.rawBody).digest();
  return inSystemTx(system, async (tx) => {
    // Two copies at the same moment: the second one waits here and then sees the first.
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`pos-state:${m.type}:${m.linkId}`]);
    const last = (await tx.query<{ hash: Buffer; at: Date }>(
      "SELECT payload_sha256 AS hash, received_at AS at FROM inbound_webhooks WHERE provider = 'deliverect' AND account_ref = $1 AND payload->>'type' = $2 AND process_error IS DISTINCT FROM 'FAILED' ORDER BY id DESC LIMIT 1", [m.linkId, m.type])).rows[0];
    if (last?.hash.equals(hash) && now.getTime() - last.at.getTime() < REPEAT_WITHIN_MS) return null;
    const facts = { type: m.type, account: m.linkId, object_id: null, livemode: m.livemode };
    const row = await tx.query<{ id: string }>("SELECT nextval(pg_get_serial_sequence('inbound_webhooks', 'id'))::text AS id");
    const id = row.rows[0]?.id ?? "";
    await tx.query(
      "INSERT INTO inbound_webhooks (id, provider, provider_event_id, account_ref, received_at, signature_valid, payload_sha256, payload) VALUES ($1, 'deliverect', $2, $3, $4, true, $5, $6)",
      [id, `${m.type}:${m.linkId}:${id}`, m.linkId, now, hash, JSON.stringify({ ...m.extra, ...facts })]);
    return id;
  });
}

/** Acting on it failed on our side: the same message again is not a repeat, it is the second try. */
export async function stateMessageFailed(system: Pool, id: string, now: Date): Promise<void> {
  await system.query("UPDATE inbound_webhooks SET process_error = 'FAILED', processed_at = $2 WHERE id = $1", [id, now]);
}
