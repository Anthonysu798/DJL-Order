// Signing out, for a member of staff (09 §1): the session ends and `auth.sign_out` is written in the same transaction.
// Anyone else's sign-out is not handled here (identity/session.ts endSession, under their own row-level rights).
import type { PoolClient } from "pg";
import { cleanIp } from "../identity/index.ts";
import { inSystemTx } from "../payments/index.ts";
import type { AdminDeps } from "./adminAccess.ts";
import { idleLimit, LIVE_SESSION } from "./liveSessions.ts";

interface Row { id: string; user_id: string; kind: string; live: boolean }

/** True → the session belonged to someone with a staff role and is now ended. False → not staff; nothing was changed.
 *  The row is inserted directly, not through writeAudit: its write limit throws, and signing out must never be refused.
 *  A session that had already expired or gone idle is closed without a row, so an old cookie cannot write as its owner. */
export async function signOutStaff(deps: Pick<AdminDeps, "pool" | "clock">, sessionHashHex: string, who: { readonly requestId: string; readonly ip: string | null }): Promise<boolean> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx: PoolClient) => {
    const { rows } = await tx.query<Row>(
      `SELECT s.id, s.user_id, s.kind, (${LIVE_SESSION}) AS live FROM web_sessions s
        WHERE s.token_hash = decode($1, 'hex') AND s.revoked_at IS NULL AND s.kind <> 'DEVICE'
          AND EXISTS (SELECT 1 FROM platform_roles r WHERE r.user_id = s.user_id AND r.revoked_at IS NULL)
        FOR UPDATE OF s`, [sessionHashHex, now, idleLimit(now)]);
    const session = rows[0];
    if (!session) return false;
    await tx.query("UPDATE web_sessions SET revoked_at = $2 WHERE id = $1", [session.id, now]);
    if (session.live) {
      await tx.query(
        `INSERT INTO audit_log (occurred_at, actor_kind, actor_id, actor_ip, channel, action, target_kind, target_id, before, after, reason, request_id)
         VALUES ($1, 'ADMIN', $2, $3, 'admin', 'auth.sign_out', 'session', $4, $5, NULL, NULL, $6)`,
        [now, session.user_id, cleanIp(who.ip), session.id, JSON.stringify({ kind: session.kind }), who.requestId]);
    }
    return true;
  });
}
