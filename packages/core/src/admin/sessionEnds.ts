// When the session a member of staff is using ends (09 §1): after 30 idle minutes, and 8 hours after sign-in whatever
// happens. The console asks so it can warn a few minutes before. Reading it changes nothing: whether the request that
// asks counts as activity was decided before it got here, by the `X-Maple-Background` mark (identity/session.ts). Asked
// without the mark it is the console's "Stay signed in": the answer already holds the new idle end.
import { AppError, type StaffSessionEnds } from "@maple/contracts";
import { ADMIN_IDLE_MS } from "../identity/index.ts";
import type { AdminActor, AdminDeps } from "./adminAccess.ts";

interface Row { kind: string; last_seen_at: Date; expires_at: Date }

/** `sessionHashHex` is the session this request came with. Only the caller's own row is read. */
export async function readSessionEnds(deps: Pick<AdminDeps, "pool" | "clock">, actor: AdminActor, sessionHashHex: string): Promise<StaffSessionEnds> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<Row>(
    "SELECT kind, last_seen_at, expires_at FROM web_sessions WHERE token_hash = decode($1, 'hex') AND user_id = $2 AND revoked_at IS NULL", [sessionHashHex, actor.userId]);
  const row = rows[0];
  if (!row) throw new AppError("NOT_FOUND", "Not found");
  // Only a console session (ADMIN) goes idle; the others slide and are used here in local development alone.
  const idleEndsAt = row.kind === "ADMIN" ? new Date(row.last_seen_at.getTime() + ADMIN_IDLE_MS) : null;
  return { now: now.toISOString(), idle_ends_at: idleEndsAt?.toISOString() ?? null, ends_at: row.expires_at.toISOString() };
}
