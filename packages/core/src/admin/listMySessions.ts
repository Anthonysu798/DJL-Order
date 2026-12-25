// "Where you're signed in" (09 §1, SEC-013): a member of staff's own sessions that still work, newest first. Any staff
// role. Runs on the system pool like every admin service, and every statement is tied to the caller's own user id.
import type { StaffSession } from "@maple/contracts";
import type { AdminActor, AdminDeps } from "./adminAccess.ts";
import { idleLimit, LIVE_SESSION } from "./liveSessions.ts";

const MAX_LISTED = 200;
interface Row { id: string; kind: StaffSession["kind"]; created_at: Date; last_seen_at: Date; expires_at: Date; user_agent: string | null; ip: string | null; current: boolean }

/** `sessionHashHex` is the session this request came with; it only marks which row is "this one". */
export async function listMySessions(deps: Pick<AdminDeps, "pool" | "clock">, actor: AdminActor, sessionHashHex: string): Promise<StaffSession[]> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<Row>(
    `SELECT id, kind, created_at, last_seen_at, expires_at, user_agent, host(created_ip) AS ip, token_hash = decode($4, 'hex') AS current
       FROM web_sessions WHERE user_id = $1 AND ${LIVE_SESSION}
      ORDER BY created_at DESC, id DESC LIMIT ${MAX_LISTED}`, [actor.userId, now, idleLimit(now), sessionHashHex]);
  return rows.map((r) => ({
    id: r.id, current: r.current, kind: r.kind, created_at: r.created_at.toISOString(), last_seen_at: r.last_seen_at.toISOString(), expires_at: r.expires_at.toISOString(),
    user_agent: r.user_agent, ip: r.ip,
  }));
}
