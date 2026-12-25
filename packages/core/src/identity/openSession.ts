// A new web session for someone who just proved who they are. The caller's transaction already runs as that person (RLS).
import { uuidv7 } from "@maple/db";
import type { ClientBase } from "pg";
import type { AuthCrypto, IdentityPolicy, SessionKind } from "./ports.ts";
import { cleanIp, cleanUserAgent, type SessionDevice } from "./sessionDevice.ts";

export interface OpenedSession { readonly id: string; readonly token: string; readonly userId: string; readonly expiresAt: Date }

/** `device` is where the request came from (SEC-013, 0066); absent for callers that have no request, such as tests. */
export async function openSession(
  tx: ClientBase, deps: { readonly crypto: Pick<AuthCrypto, "issueSessionToken"> }, policy: IdentityPolicy,
  who: { readonly userId: string; readonly kind: SessionKind; readonly now: Date; readonly device?: SessionDevice | null },
): Promise<OpenedSession> {
  const { token, hash } = deps.crypto.issueSessionToken();
  const expiresAt = new Date(who.now.getTime() + policy.sessionTtlMs[who.kind]);
  const id = uuidv7(who.now.getTime());
  await tx.query(
    `INSERT INTO web_sessions (id, token_hash, user_id, kind, recent_auth_at, last_seen_at, expires_at, created_at, user_agent, created_ip)
     VALUES ($1, $2, $3, $4, $5, $5, $6, $5, $7, $8)`,
    [id, hash, who.userId, who.kind, who.now, expiresAt, cleanUserAgent(who.device?.userAgent), cleanIp(who.device?.ip)]);
  return { id, token, userId: who.userId, expiresAt };
}
