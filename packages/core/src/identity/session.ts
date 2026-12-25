// Resolve and end web sessions (SEC-013). The cookie is hashed at the edge; only the hash reaches the database.
import type { IdentityDeps, IdentityPolicy, SessionKind } from "./ports.ts";
import { withActor } from "@maple/db";

export interface ActiveSession {
  readonly userId: string;
  readonly kind: SessionKind;
  readonly recentAuthAt: Date;
  readonly expiresAt: Date;
  /** The store tablet this sign-in belongs to; null for people. */
  readonly deviceId: string | null;
}

const TOUCH_EVERY_MS = 60_000;
/** 09 §1: an admin session ends 8 h after sign-in whatever happens, or after 30 idle minutes. Others slide. */
export const ADMIN_IDLE_MS = 30 * 60_000;

interface Row { user_id: string; kind: SessionKind; recent_auth_at: Date; last_seen_at: Date; expires_at: Date; device_id: string | null }

export interface ResolveOptions {
  /** The page asked by itself (a poll, header `X-Maple-Background: 1`), nobody touched anything. Such a request is
   *  answered while the session lives, but it is not activity: it never moves an ADMIN session's idle clock (09 §1). */
  readonly background?: boolean;
}

/** Returns null for unknown, revoked or expired sessions. Slides the expiry at most once a minute. */
export async function resolveSession(deps: Omit<IdentityDeps, "crypto">, policy: IdentityPolicy, tokenHashHex: string, options: ResolveOptions = {}): Promise<ActiveSession | null> {
  const now = deps.clock.now();
  return withActor(deps.pool, { kind: "anonymous", sessionHash: tokenHashHex }, async (tx) => {
    const found = await tx.query<Row>(
      `SELECT user_id, kind, recent_auth_at, last_seen_at, expires_at, device_id FROM web_sessions
       WHERE token_hash = decode($1, 'hex') AND revoked_at IS NULL AND expires_at > $2`, [tokenHashHex, now]);
    const row = found.rows[0];
    if (!row) return null;
    if (row.kind === "ADMIN" && now.getTime() - row.last_seen_at.getTime() > ADMIN_IDLE_MS) return null;
    let expiresAt = row.expires_at;
    const unattended = row.kind === "ADMIN" && options.background === true;
    if (!unattended && now.getTime() - row.last_seen_at.getTime() > TOUCH_EVERY_MS) {
      if (row.kind !== "ADMIN") expiresAt = new Date(now.getTime() + policy.sessionTtlMs[row.kind]);
      await tx.query("UPDATE web_sessions SET last_seen_at = $2, expires_at = $3 WHERE token_hash = decode($1, 'hex')", [tokenHashHex, now, expiresAt]);
    }
    return { userId: row.user_id, kind: row.kind, recentAuthAt: row.recent_auth_at, expiresAt, deviceId: row.device_id };
  });
}

export async function endSession(deps: Omit<IdentityDeps, "crypto">, tokenHashHex: string): Promise<void> {
  await withActor(deps.pool, { kind: "anonymous", sessionHash: tokenHashHex }, async (tx) => {
    await tx.query("UPDATE web_sessions SET revoked_at = $2 WHERE token_hash = decode($1, 'hex') AND revoked_at IS NULL", [tokenHashHex, deps.clock.now()]);
  });
}
