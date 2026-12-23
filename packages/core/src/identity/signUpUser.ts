// Account creation at the end of a SIGN_UP challenge (08 §3 step 1). Runs inside verifySignIn's transaction, after
// the code matched. The profile email must hash to the challenge's destination, so nobody can sign up an address
// they did not receive the code at. Never logs the address or the name.
import { applyActorContext, uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import type { IdentityDeps } from "./ports.ts";
import type { LocaleCodeValue } from "@maple/contracts";

export interface SignUpProfileInput {
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly locale: LocaleCodeValue;
}

/** Returns the new (or concurrently created) user id, or null when the profile does not match the challenge. */
export async function signUpUser(
  tx: PoolClient, deps: IdentityDeps, challenge: { id: string; destinationHash: Buffer }, profile: SignUpProfileInput,
): Promise<string | null> {
  const email = deps.crypto.normalizeEmail(profile.email);
  if (!email || !deps.crypto.destinationHash(email).equals(challenge.destinationHash)) return null;
  const now = deps.clock.now();
  const userId = uuidv7(now.getTime());
  await applyActorContext(tx, { kind: "customer", userId, actorKey: `user:${userId}`, challengeId: challenge.id });
  const displayName = `${profile.firstName.trim()} ${profile.lastName.trim()}`.slice(0, 121);
  const inserted = await tx.query(
    `INSERT INTO users (id, auth_subject, email, email_hash, display_name, locale, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7) ON CONFLICT DO NOTHING`,
    [userId, `maple-otp|${userId}`, email, challenge.destinationHash, displayName, profile.locale, now]);
  if (inserted.rowCount === 1) return userId;
  // Lost a race with another sign-up for the same address: sign in to that account instead.
  const existing = await tx.query<{ id: string | null }>("SELECT auth_user_id_for_email($1) AS id", [email]);
  return existing.rows[0]?.id ?? null;
}
