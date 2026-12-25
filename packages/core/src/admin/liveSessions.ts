// Which sessions a person can still use (SEC-013, 09 §1): the rule of identity/session.ts resolveSession, as SQL, so
// "where you're signed in" never lists a session the next request would refuse.
import { ADMIN_IDLE_MS } from "../identity/index.ts";

/** A condition over `web_sessions`. Every query that uses it passes "now" as $2 and `idleLimit(now)` as $3.
 *  A store tablet (DEVICE) is not a person's session: it is taken away in the restaurant's settings (08 §7a). */
export const LIVE_SESSION = "kind <> 'DEVICE' AND revoked_at IS NULL AND expires_at > $2 AND (kind <> 'ADMIN' OR last_seen_at >= $3)";

export const idleLimit = (now: Date): Date => new Date(now.getTime() - ADMIN_IDLE_MS);
