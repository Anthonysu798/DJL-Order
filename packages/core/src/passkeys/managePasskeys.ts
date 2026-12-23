// A person's own sign-in passkeys (SEC-014). Changing them needs a fresh sign-in, because it outlives the session: whoever
// borrows an open laptop must not leave with a key to the restaurant, or take the owner's away. The account's email is told every time.
import { AppError, type PasskeyRow } from "@maple/contracts";
import { withActor, type DbActorContext } from "@maple/db";
import type { Clock } from "@maple/domain";
import type { ClientBase, Pool } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { insertPasskey, listPasskeyRows, passkeyRefused, toWire } from "./passkeyRows.ts";
import type { PasskeyCrypto } from "./ports.ts";

const RECENT_AUTH_MS = 10 * 60_000;
export interface PasskeyDeps { readonly pool: Pool; readonly clock: Clock; readonly passkeys: PasskeyCrypto }
export interface PasskeyOwner { readonly userId: string; readonly recentAuthAt: Date }

const own = (userId: string): DbActorContext => ({ kind: "customer", userId, actorKey: `user:${userId}` });
const wire = async (tx: ClientBase, userId: string) => (await listPasskeyRows(tx, userId, "SIGN_IN")).map(toWire);

function assertRecent(owner: PasskeyOwner, now: Date): void {
  if (now.getTime() - owner.recentAuthAt.getTime() > RECENT_AUTH_MS) throw new AppError("STEP_UP_REQUIRED", "Sign in again to change your passkeys.");
}

export const listPasskeys = (deps: Pick<PasskeyDeps, "pool">, userId: string): Promise<PasskeyRow[]> => withActor(deps.pool, own(userId), (tx) => wire(tx, userId));

export async function startPasskey(deps: PasskeyDeps, owner: PasskeyOwner): Promise<Record<string, unknown>> {
  const now = deps.clock.now();
  assertRecent(owner, now);
  const { existing, email } = await withActor(deps.pool, own(owner.userId), async (tx) => ({
    existing: await listPasskeyRows(tx, owner.userId, "SIGN_IN"),
    email: (await tx.query<{ email: string | null }>("SELECT email FROM users WHERE id = $1", [owner.userId])).rows[0]?.email,
  }));
  // The address only names the entry in the person's own password manager.
  return deps.passkeys.creationOptions({ scope: "SIGN_IN", userId: owner.userId, userName: email ?? "DJL Order", existing, now });
}

export async function addPasskey(deps: PasskeyDeps, owner: PasskeyOwner, input: { label: string; credential: unknown }): Promise<PasskeyRow[]> {
  const now = deps.clock.now();
  assertRecent(owner, now);
  const passkey = await deps.passkeys.verifyCreation({ scope: "SIGN_IN", userId: owner.userId, response: input.credential, now });
  if (!passkey) throw passkeyRefused();
  return withActor(deps.pool, own(owner.userId), async (tx) => {
    const id = await insertPasskey(tx, { userId: owner.userId, scope: "SIGN_IN", label: input.label, passkey, now });
    await enqueueEffect(tx, { topic: "account.passkey_added", aggregateId: id, effectKey: `account.passkey_added:${id}`, payload: { user_id: owner.userId } });
    return wire(tx, owner.userId);
  });
}

/** Signing in by email always remains, so any of them may go. */
export async function removePasskey(deps: Pick<PasskeyDeps, "pool" | "clock">, owner: PasskeyOwner, id: string): Promise<PasskeyRow[]> {
  assertRecent(owner, deps.clock.now());
  return withActor(deps.pool, own(owner.userId), async (tx) => {
    const { rowCount } = await tx.query("DELETE FROM passkeys WHERE id = $1", [id]);
    if (rowCount === 0) throw new AppError("NOT_FOUND", "Not found");
    return wire(tx, owner.userId);
  });
}

/** Worker: used challenges that would be refused as too old anyway. */
export async function sweepPasskeyChallenges(deps: Pick<PasskeyDeps, "pool" | "clock">): Promise<number> {
  return (await deps.pool.query("DELETE FROM passkey_challenges_used WHERE expires_at < $1", [deps.clock.now()])).rowCount ?? 0;
}
