// End one of your own sessions (09 §1, SEC-013): the laptop left at home, the browser you don't recognise.
import { AppError } from "@maple/contracts";
import { inSystemTx } from "../payments/index.ts";
import { writeAudit, type AdminActor, type AdminDeps } from "./adminAccess.ts";
import { idleLimit, LIVE_SESSION } from "./liveSessions.ts";

/** An id that is a colleague's, already ended or made up answers the same 404: nobody learns which sessions exist.
 *  `current` → the caller just ended the session they are using, and the edge clears its cookies. */
export async function revokeMySession(deps: Pick<AdminDeps, "pool" | "clock">, actor: AdminActor, sessionId: string, sessionHashHex: string): Promise<{ current: boolean }> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ kind: string; current: boolean }>(
      `UPDATE web_sessions SET revoked_at = $2 WHERE user_id = $1 AND id = $4 AND ${LIVE_SESSION}
       RETURNING kind, token_hash = decode($5, 'hex') AS current`, [actor.userId, now, idleLimit(now), sessionId, sessionHashHex]);
    const ended = rows[0];
    if (!ended) throw new AppError("NOT_FOUND", "Not found");
    await writeAudit(tx, actor, { action: "session.revoke", targetKind: "session", targetId: sessionId, before: { kind: ended.kind, current: ended.current }, after: null, reason: null, now });
    return { current: ended.current };
  });
}
