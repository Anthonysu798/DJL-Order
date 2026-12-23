// Reading and writing passkeys inside the caller's transaction: RLS decides whose (app_rw), or the admin service does.
import { AppError, type PasskeyRow } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import type { ClientBase } from "pg";
import type { KnownPasskey, NewPasskey, PasskeyScope } from "./ports.ts";

const MAX_PASSKEYS = 10;
/** Longer than a challenge lives, so a used one is remembered until it would be refused anyway. */
const REMEMBER_MS = 60 * 60_000;

export interface PasskeyDbRow extends KnownPasskey { readonly id: string; readonly label: string; readonly createdAt: Date; readonly lastUsedAt: Date | null }

/** One answer for a bad signature, another site, an old or used challenge, an unknown key. */
export const passkeyRefused = () => new AppError("OTP_INVALID", "That passkey didn't work. Try again, or use another way to sign in.", { reason: "PASSKEY" });

export async function listPasskeyRows(tx: ClientBase, userId: string, scope: PasskeyScope): Promise<PasskeyDbRow[]> {
  const { rows } = await tx.query<{ id: string; credential_id: string; public_key: Buffer; sign_count: string; transports: string[]; label: string; created_at: Date; last_used_at: Date | null }>(
    "SELECT id, credential_id, public_key, sign_count, transports, label, created_at, last_used_at FROM passkeys WHERE user_id = $1 AND scope = $2 ORDER BY created_at", [userId, scope]);
  return rows.map((r) => ({ id: r.id, credentialId: r.credential_id, publicKey: r.public_key, signCount: Number.parseInt(r.sign_count, 10), transports: r.transports,
    label: r.label, createdAt: r.created_at, lastUsedAt: r.last_used_at }));
}

export const toWire = (k: PasskeyDbRow): PasskeyRow => ({ id: k.id, label: k.label, created_at: k.createdAt.toISOString(), last_used_at: k.lastUsedAt?.toISOString() ?? null });

/** A challenge is good for one answer, whoever sends it again. */
export async function spendChallenge(tx: ClientBase, challenge: string, now: Date): Promise<void> {
  const { rows } = await tx.query<{ ok: boolean }>("SELECT passkey_challenge_use($1, $2) AS ok", [challenge, new Date(now.getTime() + REMEMBER_MS)]);
  if (!rows[0]?.ok) throw passkeyRefused();
}

export async function insertPasskey(tx: ClientBase, i: { userId: string; scope: PasskeyScope; label: string; passkey: NewPasskey; now: Date }): Promise<string> {
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 39))", [`${i.scope}:${i.userId}`]); // two at once must both be counted
  if ((await listPasskeyRows(tx, i.userId, i.scope)).length >= MAX_PASSKEYS) throw new AppError("INVALID_TRANSITION", "You have 10 passkeys. Remove one first.", { reason: "PASSKEY_LIMIT" });
  await spendChallenge(tx, i.passkey.challenge, i.now);
  const id = uuidv7(i.now.getTime());
  try {
    await tx.query(
      `INSERT INTO passkeys (id, user_id, scope, credential_id, public_key, sign_count, transports, label, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, i.userId, i.scope, i.passkey.credentialId, Buffer.from(i.passkey.publicKey), i.passkey.signCount, [...i.passkey.transports], i.label, i.now]);
  } catch (error) {
    if ((error as { code?: string }).code === "23505") throw passkeyRefused(); // already registered, here or by someone else
    throw error;
  }
  return id;
}

export async function touchPasskey(tx: ClientBase, id: string, signCount: number, now: Date): Promise<void> {
  await tx.query("UPDATE passkeys SET sign_count = $2, last_used_at = $3 WHERE id = $1", [id, signCount, now]);
}
