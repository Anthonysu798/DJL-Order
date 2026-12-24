// An event that can't be handled yet waits longer each time and lets newer ones pass; after about four hours of tries a
// person gets it. The count lives in `inbound_webhooks.process_error` as "tries|next try (epoch s)|why", so no event is ever
// asked about by oldest-first alone: fifty hopeless ones would otherwise block every restaurant's news.
import type { Pool } from "pg";
import { inSystemTx, openException } from "../payments/index.ts";

const FIRST_WAIT_S = 5;
const LONGEST_WAIT_S = 600;
export const GIVE_UP_AFTER = 30;

/** SQL over `inbound_webhooks`: how often it was tried, and that its next try is due at $1. */
export const TRIES = "COALESCE(substring(process_error from '^([0-9]+)[|]')::int, 0)";
export const TRY_DUE = "COALESCE(substring(process_error from '^[0-9]+[|]([0-9]+)[|]')::bigint, 0) <= extract(epoch FROM $1::timestamptz)";

export interface TriedEvent { readonly id: string; readonly provider: string; readonly account: string | null; readonly type: string; readonly tries: number }

/** True when it is given up: the row is closed and staff have a case. */
export async function tryLater(pool: Pool, e: TriedEvent, why: string, now: Date): Promise<boolean> {
  const tries = e.tries + 1;
  const wait = Math.min(FIRST_WAIT_S * 2 ** Math.min(tries - 1, 20), LONGEST_WAIT_S);
  const note = `${tries}|${Math.ceil(now.getTime() / 1000) + wait}|${why.slice(0, 60)}`;
  if (tries < GIVE_UP_AFTER) {
    await pool.query("UPDATE inbound_webhooks SET process_error = $2 WHERE id = $1", [e.id, note]);
    return false;
  }
  await inSystemTx(pool, async (tx) => {
    const closed = await tx.query("UPDATE inbound_webhooks SET process_error = $2, processed_at = $3 WHERE id = $1 AND processed_at IS NULL", [e.id, note, now]);
    if (!closed.rowCount) return;
    const store = await tx.query<{ id: string }>(
      "SELECT store_id AS id FROM pos_connections WHERE provider = upper($1) AND (external_merchant_id = $2 OR external_location_id = $2) ORDER BY (status = 'REVOKED'), created_at LIMIT 1", [e.provider, e.account]);
    await openException(tx, { orderId: null, storeId: store.rows[0]?.id ?? null, type: "POS_UNKNOWN", severity: "P2", slaMinutes: 24 * 60, now,
      details: { reason: "EVENT_GIVEN_UP", provider: e.provider, event_type: e.type, webhook_id: e.id, tries, last_error: why.slice(0, 60) } });
  });
  return true;
}
