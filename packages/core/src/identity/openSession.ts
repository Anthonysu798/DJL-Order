// A new web session for someone who just proved who they are. The caller's transaction already runs as that person (RLS).
import { uuidv7 } from "@maple/db";
import type { ClientBase } from "pg";
import type { AuthCrypto, IdentityPolicy, SessionKind } from "./ports.ts";

export async function openSession(
  tx: ClientBase, deps: { readonly crypto: Pick<AuthCrypto, "issueSessionToken"> }, policy: IdentityPolicy, who: { readonly userId: string; readonly kind: SessionKind; readonly now: Date },
): Promise<{ token: string; userId: string; expiresAt: Date }> {
  const { token, hash } = deps.crypto.issueSessionToken();
  const expiresAt = new Date(who.now.getTime() + policy.sessionTtlMs[who.kind]);
  await tx.query(
    `INSERT INTO web_sessions (id, token_hash, user_id, kind, recent_auth_at, last_seen_at, expires_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $5, $6, $5)`, [uuidv7(who.now.getTime()), hash, who.userId, who.kind, who.now, expiresAt]);
  return { token, userId: who.userId, expiresAt };
}
