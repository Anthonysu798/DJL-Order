// Which menus to read now (specs/02 §10.3 cadence), and one at a time per link. Due: just linked or asked for (no sync
// yet), a change Square told us about, or the nightly read at 03:30 store time, which also covers a lost webhook. Deliverect
// sends its menu instead: due when one came since the last time.
// It has its own job and not the outbox: a slow menu must never hold up payments.
import type { Pool } from "pg";
import { inSystemTx, type SweepReport } from "../payments/index.ts";
import { capabilityEnabled } from "../access/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { CONNECTION_COLUMNS, lockConnection, pauseForPos, setNote, type ConnectionRow } from "./connectionRows.ts";
import { posError, type PosDeps } from "./posDeps.ts";
import { IS_MENU_OF_LINK } from "./pushedMenu.ts";
import { MenuTooLong, syncPosMenu } from "./syncPosMenu.ts";

/** Several edits in a row become one read. With the job's 10 s this stays within the minute. */
const SETTLE_SECONDS = 15;
const PER_RUN = 3;
const STALE_HOURS = 72;
const NIL_AGGREGATE = "00000000-0000-0000-0000-000000000000";

/** Waiting after failures, per link: 30 s, 1 min, … 15 min. Kept in the worker; a restart simply tries again. `ours`: the
 *  last try failed before or after the till (keys we can't open, our own error), so the till is not to blame. */
export type SyncWaits = Map<string, { readonly failures: number; readonly notBefore: number; readonly ours: boolean }>;

const DUE = `
  SELECT ${CONNECTION_COLUMNS}, s.province, s.city FROM pos_connections c JOIN stores s ON s.id = c.store_id
  WHERE c.provider <> 'MOCK' AND c.status IN ('ACTIVE','DEGRADED') AND COALESCE((c.last_error::jsonb ->> 'disconnecting')::boolean, false) = false AND (
    (c.provider = 'DELIVERECT' AND EXISTS (SELECT 1 FROM inbound_webhooks w WHERE ${IS_MENU_OF_LINK} AND (c.last_catalog_sync_at IS NULL OR w.received_at >= c.last_catalog_sync_at)))
    OR (c.provider <> 'DELIVERECT' AND (c.last_catalog_sync_at IS NULL
    OR c.last_catalog_sync_at < ((($1::timestamptz AT TIME ZONE s.timezone) - interval '3 hours 30 minutes')::date + time '03:30') AT TIME ZONE s.timezone
    OR EXISTS (SELECT 1 FROM inbound_webhooks w WHERE w.provider = 'square' AND w.account_ref = c.external_merchant_id AND w.payload->>'type' = 'catalog.version.updated'
         AND w.received_at >= c.last_catalog_sync_at AND w.received_at <= $1::timestamptz - make_interval(secs => ${SETTLE_SECONDS})))))
  ORDER BY c.last_catalog_sync_at NULLS FIRST, c.id`;

/** One worker at a time per key. A session lock, because the provider is asked in between and no transaction may be open. */
export async function withPosLock<T>(pool: Pool, key: string, fn: () => Promise<T>): Promise<T | null> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    const { rows } = await client.query<{ ok: boolean }>("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS ok", [`pos:${key}`]);
    if (!rows[0]?.ok) return null;
    try { return await fn(); } finally {
      await client.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [`pos:${key}`]).catch((e: unknown) => { broken = e as Error; });
    }
  } finally {
    client.release(broken); // a connection that couldn't unlock is closed, which unlocks it
  }
}

async function syncOne(deps: PosDeps, c: ConnectionRow): Promise<void> {
  const token = await deps.posToken(c.credentials_secret_ref, c.provider, c.store_id);
  if (token === null) { await setNote(deps.pool, c.id, { refused: true }); throw new Error("no keys for this link"); }
  await syncPosMenu(deps, c, token);
}

export async function runPosSyncs(deps: PosDeps, waits: SyncWaits): Promise<SweepReport> {
  const now = deps.clock.now();
  const due = (await deps.pool.query<ConnectionRow & { province: string; city: string }>(DUE, [now])).rows.filter((c) => (waits.get(c.id)?.notBefore ?? 0) <= now.getTime());
  const report = { checked: due.length, changed: 0, failed: 0 };
  for (const c of due.slice(0, PER_RUN)) {
    if (!deps.posAdapter(c.provider)) continue;
    if (!await capabilityEnabled(deps.pool, `pos.${c.provider.toLowerCase()}`, { storeId: c.store_id, province: c.province, city: c.city })) continue;
    try {
      const done = await withPosLock(deps.pool, `sync:${c.id}`, async () => { await syncOne(deps, c); return true; });
      if (done) report.changed++;
      waits.delete(c.id);
    } catch (thrown) {
      const e = posError(thrown);
      const failures = (waits.get(c.id)?.failures ?? 0) + 1;
      waits.set(c.id, { failures, notBefore: now.getTime() + Math.min(30_000 * 2 ** (failures - 1), 15 * 60_000), ours: e === null && !(thrown instanceof MenuTooLong) });
      // A refused key is looked at by pos.links, which asks again before ending anything.
      await setNote(deps.pool, c.id, e?.kind === "UNAUTHORIZED" ? { refused: true } : failures >= 3 ? { sync_failed: true } : {});
      deps.logger.warn("pos.sync_failed", { connection_id: c.id, kind: e?.kind ?? (thrown instanceof Error ? thrown.name : "unknown"), failures });
      report.failed++;
    }
  }
  report.changed += await pauseStale(deps, waits, now);
  return report;
}

interface Stale { id: string; store_id: string; provider: ConnectionRow["provider"]; province: string; city: string; at: Date }
type OurFault = "SWITCH_OFF" | "NOT_SET_UP" | "OUR_ERROR";

/** Whose fault is it that a menu is old? Null: nobody tried yet in this worker, so nothing can be said (a restart after a long
 *  stop of our own must not pause everybody). */
async function whoseFault(deps: PosDeps, waits: SyncWaits, c: Stale): Promise<OurFault | "TILL" | null> {
  if (!deps.posAdapter(c.provider)) return "NOT_SET_UP";
  if (!await capabilityEnabled(deps.pool, `pos.${c.provider.toLowerCase()}`, { storeId: c.store_id, province: c.province, city: c.city })) return "SWITCH_OFF";
  const last = waits.get(c.id);
  return last ? (last.ours ? "OUR_ERROR" : "TILL") : null;
}

/** POS-008: three days without reading the menu means prices nobody can vouch for. The next good read reopens the store.
 *  Only when the till doesn't let us read: if we are the reason, the restaurant is neither paused nor told, and staff get one
 *  email per reason. A menu that is sent to us says nothing by staying away: Deliverect only sends changes. */
async function pauseStale(deps: PosDeps, waits: SyncWaits, now: Date): Promise<number> {
  const { rows } = await deps.pool.query<Stale>(
    `SELECT c.id, c.store_id, c.provider, s.province, s.city, c.last_catalog_sync_at AS at FROM pos_connections c JOIN stores s ON s.id = c.store_id JOIN menu_versions m ON m.id = s.active_menu_version_id
     WHERE c.provider NOT IN ('MOCK','DELIVERECT') AND c.status IN ('ACTIVE','DEGRADED') AND s.status = 'LIVE' AND c.last_catalog_sync_at < $1::timestamptz - make_interval(hours => ${STALE_HOURS})
       AND EXISTS (SELECT 1 FROM menu_items i JOIN external_mappings x ON x.stable_key = i.stable_key AND x.pos_connection_id = c.id WHERE i.menu_version_id = m.id)
     ORDER BY c.last_catalog_sync_at, c.id`, [now]);
  const ours = new Map<string, { readonly provider: string; readonly fault: OurFault; readonly since: Date }>();
  let paused = 0;
  for (const r of rows) {
    const fault = await whoseFault(deps, waits, r);
    if (fault === "TILL") paused += await pauseOne(deps, r.id, now);
    else if (fault !== null && !ours.has(`${r.provider}:${fault}`)) ours.set(`${r.provider}:${fault}`, { provider: r.provider, fault, since: r.at });
  }
  for (const [key, o] of ours) {
    // The oldest read names this trouble: it stays the same until menus are read again, so there is one email.
    await inSystemTx(deps.pool, (tx) => enqueueEffect(tx, { topic: "admin.alert", aggregateId: NIL_AGGREGATE, effectKey: `pos-stale-ours:${key}:${o.since.getTime()}`, availableAt: now, payload: { template: "admin.pos_stale", key: o.provider, scope: o.fault } }));
  }
  return paused;
}

async function pauseOne(deps: PosDeps, id: string, now: Date): Promise<number> {
  return inSystemTx(deps.pool, async (tx) => {
    const c = await lockConnection(tx, id);
    if (!c?.last_catalog_sync_at || c.status === "REVOKED" || !await pauseForPos(tx, c.store_id, "POS_STALE")) return 0;
    await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: c.store_id, effectKey: `pos-stale:${c.id}:${c.last_catalog_sync_at.getTime()}`, availableAt: now, payload: { store_id: c.store_id, template: "pos.stale", channel: "EMAIL" } });
    return 1;
  });
}
