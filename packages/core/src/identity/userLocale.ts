// Account language (07 §8): written when a signed-in person picks a language, read for their notifications.
// RLS `own` policy on users limits the update to the caller's own row.
import type { LocaleCodeValue } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { Pool } from "pg";

export async function setUserLocale(pool: Pool, userId: string, locale: LocaleCodeValue, now: Date): Promise<void> {
  await withActor(pool, { kind: "customer", userId, actorKey: `user:${userId}` }, async (tx) => {
    await tx.query("UPDATE users SET locale = $2, updated_at = $3, version = version + 1 WHERE id = $1 AND locale IS DISTINCT FROM $2", [userId, locale, now]);
  });
}
