// Linked MCP callers (specs/06 §4, §11): the verified token's `sub` maps to users.auth_subject. A first call creates the
// user (no email, no name: the authorization server owns those until the user adds them). LOCKED/DELETED accounts get
// null, and the edge then treats the caller as unlinked.
import { uuidv7, withActor } from "@maple/db";
import type { Clock } from "@maple/domain";
import type { Pool } from "pg";

export interface LinkedUser {
  readonly userId: string;
  readonly reviewMode: boolean;
}

export async function resolveLinkedUser(deps: { readonly pool: Pool; readonly clock: Clock }, subject: string): Promise<LinkedUser | null> {
  if (subject.length < 3 || subject.length > 200) return null;
  const now = deps.clock.now();
  return withActor(deps.pool, { kind: "anonymous" }, async (tx) => {
    const { rows } = await tx.query<{ user_id: string; review_mode: boolean }>(
      "SELECT user_id, review_mode FROM auth_user_for_subject($1, $2, $3)", [subject, uuidv7(now.getTime()), now]);
    const row = rows[0];
    return row ? { userId: row.user_id, reviewMode: row.review_mode } : null;
  });
}
