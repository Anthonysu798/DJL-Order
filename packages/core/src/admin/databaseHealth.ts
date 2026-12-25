// The database half of system health (09 §11a): its size, how many connections are open, and how much work waits in the
// outbox. OPS and ADMIN only. Reads counts about the machine, never a row of anyone's data.
import type { DatabaseHealth } from "@maple/contracts";
import { inSystemTx } from "../payments/index.ts";
import { allowRoles, type AdminActor, type AdminDeps } from "./adminAccess.ts";

export async function readDatabaseHealth(deps: AdminDeps, actor: AdminActor): Promise<DatabaseHealth> {
  allowRoles(actor, ["OPS", "ADMIN"]);
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const db = await tx.query<{ size: number; connections: number; max: number }>(
      `SELECT pg_database_size(current_database())::float8 AS size, current_setting('max_connections')::int AS max,
         (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database()) AS connections`);
    // Only what is due: the index on pending rows answers this without reading the rows that are done.
    const out = await tx.query<{ pending: number; oldest: number | null }>(
      `SELECT count(*)::int AS pending, floor(EXTRACT(EPOCH FROM ($1::timestamptz - min(available_at))))::int AS oldest
         FROM outbox WHERE status = 'PENDING' AND available_at <= $1`, [now]);
    const d = db.rows[0];
    const o = out.rows[0];
    return {
      database: { size_bytes: Math.round(d?.size ?? 0), connections: d?.connections ?? 0, max_connections: d?.max ?? 0 },
      outbox: { pending: o?.pending ?? 0, oldest_pending_s: o && o.pending > 0 && o.oldest !== null ? Math.max(0, o.oldest) : null },
    };
  });
}
