// Keys a restaurant or a provider gave us (M11 plan §4.6–4.7). Only app_system can read the table. Nothing here logs, and
// no caller may return an opened value to a person: pages show "Connected" and never the keys. `key` is the ring from
// CREDENTIALS_KEY_HEX that the container puts in deps.
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import { openSecret, sealSecret } from "./credentialsCipher.ts";
import { keysOf, keyVersion } from "./credentialsKey.ts";

export type CredentialsProvider = "UBER_DIRECT" | "DOORDASH_DRIVE" | "SQUARE" | "DELIVERECT";
export interface SealInput {
  readonly storeId: string;
  readonly provider: CredentialsProvider;
  readonly secret: Readonly<Record<string, string>>;
  readonly expiresAt?: Date | null;
  readonly userId: string;
  readonly now: Date;
}

const currentKey = (ring: Uint8Array): Uint8Array => keysOf(ring)[0] as Uint8Array;

export async function sealCredentials(tx: PoolClient, key: Uint8Array, i: SealInput): Promise<{ id: string }> {
  const id = uuidv7();
  const use = currentKey(key);
  await tx.query(
    "INSERT INTO provider_credentials (id, store_id, provider, sealed, key_version, expires_at, created_by, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    [id, i.storeId, i.provider, sealSecret(use, { id, storeId: i.storeId, provider: i.provider }, i.secret), keyVersion(use), i.expiresAt ?? null, i.userId, i.now]);
  return { id };
}

/** null = unknown or revoked. Give `expect` whenever the id came from another table: a row of another store is then null too. */
export async function openCredentials(
  tx: Pick<PoolClient, "query">, key: Uint8Array, id: string, expect?: { readonly storeId: string; readonly provider: CredentialsProvider },
): Promise<Record<string, string> | null> {
  const { rows } = await tx.query<{ store_id: string; provider: string; sealed: Buffer }>(
    "SELECT store_id, provider, sealed FROM provider_credentials WHERE id = $1 AND revoked_at IS NULL", [id]);
  const r = rows[0];
  if (!r || (expect && (r.store_id !== expect.storeId || r.provider !== expect.provider))) return null;
  return openSecret(key, { id, storeId: r.store_id, provider: r.provider }, r.sealed);
}

/** New tokens for the same connection. false = revoked meanwhile: the new secret is not kept. */
export async function rotateCredentials(tx: PoolClient, key: Uint8Array, id: string, secret: Readonly<Record<string, string>>, expiresAt: Date | null, now: Date): Promise<boolean> {
  const { rows } = await tx.query<{ store_id: string; provider: string }>(
    "SELECT store_id, provider FROM provider_credentials WHERE id = $1 AND revoked_at IS NULL FOR UPDATE", [id]);
  const r = rows[0];
  if (!r) return false;
  const use = currentKey(key);
  await tx.query("UPDATE provider_credentials SET sealed = $2, key_version = $3, expires_at = $4, rotated_at = $5 WHERE id = $1",
    [id, sealSecret(use, { id, storeId: r.store_id, provider: r.provider }, secret), keyVersion(use), expiresAt, now]);
  return true;
}

/** Erases the keys. A second call changes nothing. */
export async function revokeCredentials(tx: PoolClient, id: string, now: Date): Promise<void> {
  await tx.query("UPDATE provider_credentials SET sealed = NULL, revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL", [id, now]);
}
