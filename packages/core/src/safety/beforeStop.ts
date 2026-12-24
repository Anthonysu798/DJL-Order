// What a store goes back to when its last food-safety stop is closed (09 §2). The first stop writes it down: whether the
// store was paused in `safety_incidents.store_before`, and the pause itself (reason, end) in the audit log, because the
// store's own columns say FOOD_SAFETY while it is stopped. A later stop on the same store copies both.
import type { PoolClient } from "pg";

export type BeforeStop =
  | { readonly status: "LIVE" }
  | { readonly status: "PAUSED"; readonly pauseReason: string; readonly pausedUntil: Date | null };

const OPENED = "store.stop.open";

/** As the newest stop of this store recorded it. A pause whose reason is lost becomes MANUAL: the restaurant reopens itself. */
export async function beforeStop(tx: PoolClient, storeId: string): Promise<BeforeStop> {
  const { rows } = await tx.query<{ store_before: "LIVE" | "PAUSED"; before: { pause_reason?: string | null; paused_until?: string | null } | null }>(
    `SELECT i.store_before, (SELECT a.before FROM audit_log a WHERE a.target_kind = 'store' AND a.target_id = i.store_id::text AND a.action = $2
        AND a.after->>'incident_id' = i.id::text ORDER BY a.id DESC LIMIT 1) AS before
     FROM safety_incidents i WHERE i.store_id = $1 ORDER BY i.opened_at DESC, i.id DESC LIMIT 1`, [storeId, OPENED]);
  const r = rows[0];
  if (r?.store_before !== "PAUSED") return { status: "LIVE" };
  const until = r.before?.paused_until;
  return r.before?.pause_reason ? { status: "PAUSED", pauseReason: r.before.pause_reason, pausedUntil: until ? new Date(until) : null } : { status: "PAUSED", pauseReason: "MANUAL", pausedUntil: null };
}

export async function recordBefore(tx: PoolClient, s: {
  readonly incidentId: string; readonly storeId: string; readonly by: string; readonly byKind: "RESTAURANT" | "STAFF"; readonly before: BeforeStop; readonly note: string; readonly now: Date;
}): Promise<void> {
  const b = s.before;
  const before = b.status === "PAUSED" ? { status: b.status, pause_reason: b.pauseReason, paused_until: b.pausedUntil?.toISOString() ?? null } : { status: b.status };
  await tx.query( // staff's own step is in the log as theirs already (admin/safetyStops.ts): this one is the system's
    `INSERT INTO audit_log (occurred_at, actor_kind, actor_id, channel, action, target_kind, target_id, before, after, reason, request_id)
     VALUES ($1, $2, $3, 'safety', $4, 'store', $5, $6, $7, $8, $9)`,
    [s.now, s.byKind === "RESTAURANT" ? "MERCHANT" : "SYSTEM", s.by, OPENED, s.storeId, JSON.stringify(before), JSON.stringify({ status: "SUSPENDED", incident_id: s.incidentId }), s.note.slice(0, 500), `stop:${s.incidentId}`]);
}
