// "Sign out everywhere else" (09 §1, SEC-013): ends every session of the caller except the one asking.
import { inSystemTx } from "../payments/index.ts";
import { writeAudit, type AdminActor, type AdminDeps } from "./adminAccess.ts";
import { idleLimit, LIVE_SESSION } from "./liveSessions.ts";

/** Answers how many were still usable, which is what the list showed. Expired ones are closed too, and not counted.
 *  Store tablets stay: they are not the person's own sign-in. */
export async function revokeOtherSessions(deps: Pick<AdminDeps, "pool" | "clock">, actor: AdminActor, sessionHashHex: string): Promise<{ revoked: number }> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ n: number }>(
      `WITH live AS (SELECT id FROM web_sessions WHERE user_id = $1 AND ${LIVE_SESSION} AND token_hash <> decode($4, 'hex')),
            ended AS (UPDATE web_sessions SET revoked_at = $2
                       WHERE user_id = $1 AND kind <> 'DEVICE' AND revoked_at IS NULL AND token_hash <> decode($4, 'hex') RETURNING id)
       SELECT count(*)::int AS n FROM live WHERE id IN (SELECT id FROM ended)`, [actor.userId, now, idleLimit(now), sessionHashHex]);
    const revoked = rows[0]?.n ?? 0;
    await writeAudit(tx, actor, { action: "session.revoke_others", targetKind: "user", targetId: actor.userId, before: null, after: { revoked }, reason: null, now });
    return { revoked };
  });
}
