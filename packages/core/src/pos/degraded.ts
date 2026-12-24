// Three tickets in a row that the till didn't take within ten minutes (02 §10.7): new orders go to the tablet only until
// it answers twice in a row again. Refusals about one order (a price, an unmapped dish) say nothing about the till.
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx, type SweepReport } from "../payments/index.ts";
import { CONNECTION_COLUMNS, lockConnection, noteOf, setNote, type ConnectionRow } from "./connectionRows.ts";
import { askAccess } from "./endAccess.ts";
import type { PosDeps } from "./posDeps.ts";

const DOWN = new Set(["TIMEOUT", "UNAVAILABLE", "RATE_LIMITED", "UNAUTHORIZED", "NOT_FOUND_AFTER_TIMEOUT"]);
const IN_A_ROW = 3;

/** Runs in the transaction that marked an order FAILED, after its event is written. */
export async function degradeAfterFailures(tx: PoolClient, f: { readonly connectionId: string; readonly storeId: string; readonly reason: string; readonly now: Date }): Promise<void> {
  if (!DOWN.has(f.reason)) return;
  if (f.reason === "UNAUTHORIZED") await setNote(tx, f.connectionId, { refused: true });
  const { rows } = await tx.query<{ reason: string | null }>(
    `SELECT e.data->>'reason' AS reason FROM order_events e JOIN orders o ON o.id = e.order_id
     WHERE o.pos_connection_id = $1 AND o.placed_at > $2::timestamptz - interval '2 hours' AND e.type IN ('pos.failed','pos.submitted') AND e.occurred_at > $2::timestamptz - interval '10 minutes'
     ORDER BY e.occurred_at DESC, e.id DESC LIMIT ${IN_A_ROW}`, [f.connectionId, f.now]);
  if (rows.length < IN_A_ROW || !rows.every((r) => r.reason !== null && DOWN.has(r.reason))) return;
  const changed = await tx.query("UPDATE pos_connections SET status = 'DEGRADED' WHERE id = $1 AND status = 'ACTIVE'", [f.connectionId]);
  if (!changed.rowCount) return;
  await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: f.storeId, effectKey: `pos-down:${f.connectionId}:${f.now.getTime()}`, availableAt: f.now, payload: { store_id: f.storeId, template: "pos.down", channel: "EMAIL" } });
}

/** Twice in a row it answers → new orders print there again. */
export async function recoverDegraded(deps: PosDeps): Promise<SweepReport> {
  const { rows } = await deps.pool.query<ConnectionRow>(`SELECT ${CONNECTION_COLUMNS} FROM pos_connections c WHERE c.status = 'DEGRADED' ORDER BY c.id LIMIT 50`);
  let changed = 0;
  for (const c of rows.filter((r) => !noteOf(r.last_error).disconnecting)) {
    const works = await askAccess(deps, c) === "WORKS";
    await inSystemTx(deps.pool, async (tx) => {
      const now = await lockConnection(tx, c.id);
      const note = noteOf(now?.last_error ?? null);
      if (now?.status !== "DEGRADED" || note.disconnecting) return;
      if (works && note.recovering) {
        await tx.query("UPDATE pos_connections SET status = 'ACTIVE' WHERE id = $1", [c.id]);
        changed++;
      }
      await setNote(tx, c.id, { recovering: works && !note.recovering ? true : null });
    });
  }
  return { checked: rows.length, changed, failed: 0 };
}
