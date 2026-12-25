// Sign in to the restaurant dashboard with a passkey instead of an email code (SEC-014). Unlocking the device is part of
// it, so the new session counts as freshly confirmed. It never opens the staff console: that has its own second step.
import { applyActorContext, withActor } from "@maple/db";
import { openSession, type IdentityDeps, type IdentityPolicy, type SessionDevice, type VerifySignInResult } from "../identity/index.ts";
import { passkeyRefused, spendChallenge, touchPasskey } from "./passkeyRows.ts";
import type { PasskeyDeps } from "./managePasskeys.ts";

/** Lists no accounts and no keys: the device shows the person what it has. */
export const passkeySignInOptions = (deps: PasskeyDeps) => deps.passkeys.requestOptions({ scope: "SIGN_IN", userId: null, allow: [], now: deps.clock.now() });

export async function signInWithPasskey(
  deps: PasskeyDeps & IdentityDeps, policy: IdentityPolicy, credential: { readonly id: string }, device?: SessionDevice,
): Promise<Omit<VerifySignInResult, "created">> {
  const now = deps.clock.now();
  return withActor(deps.pool, { kind: "anonymous" }, async (tx) => {
    const { rows } = await tx.query<{ id: string; user_id: string; public_key: Buffer; sign_count: string; transports: string[] }>(
      "SELECT id, user_id, public_key, sign_count, transports FROM passkey_for_sign_in($1)", [credential.id]);
    const k = rows[0];
    if (!k) throw passkeyRefused();
    const ok = await deps.passkeys.verifyAssertion({ scope: "SIGN_IN", userId: null, response: credential, now,
      passkey: { credentialId: credential.id, publicKey: k.public_key, signCount: Number.parseInt(k.sign_count, 10), transports: k.transports } });
    if (!ok) throw passkeyRefused();
    await spendChallenge(tx, ok.challenge, now);
    await applyActorContext(tx, { kind: "customer", userId: k.user_id, actorKey: `user:${k.user_id}` });
    await touchPasskey(tx, k.id, ok.signCount, now);
    const { token, expiresAt } = await openSession(tx, deps, policy, { userId: k.user_id, kind: "MERCHANT", now, device });
    return { token, userId: k.user_id, expiresAt };
  });
}
