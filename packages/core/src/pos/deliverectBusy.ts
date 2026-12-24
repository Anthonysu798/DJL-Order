// "Busy mode" at Deliverect (https://developers.deliverect.com/v3.0-ordering-experience/reference/channel_busy_mode):
// PAUSED stops new orders, BUSY adds minutes, ONLINE ends both. Deliverect wants to hear what the store is after the change,
// so this runs while it waits. It ends only a pause it made itself: one from the tablet, from staff, for safety or for
// payments stays, and the answer says so.
import type { DeliverectEvent } from "@maple/adapters";
import { transitionStore } from "@maple/domain";
import type { PoolClient } from "pg";
import { inSystemTx } from "../payments/index.ts";
import { endPosPause, lockConnection, noteOf, setNote, type PosNote } from "./connectionRows.ts";
import type { PosDeps } from "./posDeps.ts";

type Busy = Extract<DeliverectEvent, { kind: "BUSY" }>;
export type StoreNow = Busy["status"];
const MAX_EXTRA_MINUTES = 90; // stores.busy_extra_minutes CHECK (01 §3)

interface StoreRow { readonly status: string; readonly pause_reason: string | null; readonly paused_until: Date | null; readonly version: number; readonly busy_extra_minutes: number; readonly busy_until: Date | null }
const read = async (tx: PoolClient, id: string): Promise<StoreRow | undefined> =>
  (await tx.query<StoreRow>("SELECT status, pause_reason, paused_until, version, busy_extra_minutes, busy_until FROM stores WHERE id = $1", [id])).rows[0];

/** A shorter pause by the restaurant or for missed orders would end by itself while the till still says "closed": it is
 *  covered, and remembered, so that ONLINE gives it back its own end. Every other pause stays as it is. */
async function pause(tx: PoolClient, storeId: string, connectionId: string, s: StoreRow, now: Date): Promise<void> {
  transitionStore({ from: "LIVE", to: "PAUSED", actor: "SYSTEM" });
  const timed = s.status === "PAUSED" && (s.pause_reason === "MANUAL" || s.pause_reason === "MISSED_ORDERS") && s.paused_until !== null;
  if (s.status !== "LIVE" && !timed) return;
  const r = await tx.query<{ version: number }>("UPDATE stores SET status = 'PAUSED', pause_reason = 'MANUAL', paused_until = NULL, version = version + 1 WHERE id = $1 RETURNING version", [storeId]);
  const covered = timed && s.paused_until && s.paused_until > now ? { reason: s.pause_reason ?? "MANUAL", until: s.paused_until.toISOString() } : null;
  await setNote(tx, connectionId, { paused_version: r.rows[0]?.version ?? null, paused_over: covered });
}

/** Any change of the store since our pause (someone resumed it, paused it again or stopped it) makes it theirs. */
async function endOwnPause(tx: PoolClient, storeId: string, connectionId: string, s: StoreRow, note: PosNote, now: Date): Promise<void> {
  if (!note.paused_version) return;
  const ours = s.status === "PAUSED" && s.pause_reason === "MANUAL" && s.paused_until === null && note.paused_version === s.version;
  const covered = note.paused_over && new Date(note.paused_over.until) > now ? note.paused_over : null;
  if (ours && covered) await tx.query("UPDATE stores SET pause_reason = $2, paused_until = $3, version = version + 1 WHERE id = $1", [storeId, covered.reason, covered.until]);
  else if (ours) await endPosPause(tx, storeId, ["MANUAL"]);
  await setNote(tx, connectionId, { paused_version: null, paused_over: null });
}

const stateOf = (s: StoreRow | undefined, now: Date): StoreNow =>
  s?.status !== "LIVE" ? "PAUSED" : s.busy_extra_minutes > 0 && (s.busy_until === null || s.busy_until > now) ? "BUSY" : "ONLINE";

const linkStore = async (tx: PoolClient, linkId: string): Promise<{ id: string; store_id: string } | undefined> =>
  (await tx.query<{ id: string; store_id: string }>("SELECT id, store_id FROM pos_connections WHERE provider = 'DELIVERECT' AND external_location_id = $1 AND status <> 'REVOKED'", [linkId])).rows[0];

/** The answer to a repeated message: what the store is, nothing changed. */
export async function currentStoreState(deps: Pick<PosDeps, "pool" | "clock">, linkId: string): Promise<StoreNow | null> {
  return inSystemTx(deps.pool, async (tx) => { const c = await linkStore(tx, linkId); return c ? stateOf(await read(tx, c.store_id), deps.clock.now()) : null; });
}

/** Null: no such link. A link that isn't switched on, or is ending, changes nothing. */
export async function applyDeliverectBusy(deps: Pick<PosDeps, "pool" | "clock">, e: Busy): Promise<StoreNow | null> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const found = await linkStore(tx, e.linkId);
    const c = found && await lockConnection(tx, found.id);
    if (!c || c.status === "REVOKED") return null;
    const note = noteOf(c.last_error);
    const s = await read(tx, c.store_id);
    if (s && c.status !== "PENDING" && !note.disconnecting) {
      if (e.status === "PAUSED") await pause(tx, c.store_id, c.id, s, now);
      else {
        await endOwnPause(tx, c.store_id, c.id, s, note, now);
        const extra = e.status === "BUSY" ? Math.min(MAX_EXTRA_MINUTES, e.delayMinutes) : 0;
        // Without an end time it is the till's; the tablet always sets one (stores/setBusy.ts).
        if (extra > 0) await tx.query("UPDATE stores SET busy_extra_minutes = $2, busy_until = NULL, version = version + 1 WHERE id = $1 AND NOT (busy_extra_minutes >= $2 AND busy_until IS NOT NULL AND busy_until > $3)", [c.store_id, extra, now]);
        else await tx.query("UPDATE stores SET busy_extra_minutes = 0, version = version + 1 WHERE id = $1 AND busy_extra_minutes > 0 AND busy_until IS NULL", [c.store_id]);
      }
    }
    return stateOf(await read(tx, c.store_id), now);
  });
}
