// "Connect Square", step 2: the owner came back with a code. The state must be ours, unused, fresh, and belong to the
// person who is signed in now, who must still own that restaurant. The code is swapped outside any transaction, the tokens
// are sealed at once, and nothing is linked until the owner picks a location (bindLocation.ts).
import { AppError } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import type { MerchantActor } from "../access/index.ts";
import { requireRole } from "../access/index.ts";
import { sealCredentials } from "../credentials/index.ts";
import { inSystemTx } from "../payments/index.ts";
import type { PosTokens } from "@maple/adapters";
import type { PoolClient } from "pg";
import { decryptPii } from "../pii/index.ts";
import { auditPos, dropPending, dropSecret, noteOf, setNote, type ConnectionRow } from "./connectionRows.ts";
import { linkOfStore, ownStore } from "./ownStore.ts";
import { posError, type PosLinkDeps } from "./posDeps.ts";
import { stateHash } from "./startSquareLink.ts";

/** One answer for every reason, so a guessed or stolen state learns nothing. */
const gone = () => new AppError("NOT_FOUND", "This connection attempt is over. Start again from Settings.");

/** Uses the state up, whatever happens next. */
async function takeState(deps: PosLinkDeps, actor: MerchantActor, state: string, now: Date): Promise<{ storeId: string; verifier: string }> {
  const row = await inSystemTx(deps.pool, async (tx) => (await tx.query<{ store_id: string; verifier_enc: Buffer | null }>(
    `WITH s AS (SELECT state_hash, verifier_enc FROM provider_connect_states WHERE state_hash = $1 AND user_id = $2 AND provider = 'SQUARE' AND used_at IS NULL AND expires_at > $3 FOR UPDATE)
     UPDATE provider_connect_states p SET used_at = $3, verifier_enc = NULL FROM s WHERE p.state_hash = s.state_hash RETURNING p.store_id, s.verifier_enc`, [stateHash(state), actor.userId, now])).rows[0]);
  if (!row?.verifier_enc) throw gone();
  return { storeId: row.store_id, verifier: decryptPii(deps.piiKey, row.verifier_enc) };
}

const seal = (deps: PosLinkDeps, tx: PoolClient, storeId: string, userId: string, t: PosTokens, now: Date) =>
  sealCredentials(tx, deps.credentialsKey, { storeId, provider: "SQUARE", secret: { access_token: t.accessToken, refresh_token: t.refreshToken }, expiresAt: t.expiresAt, userId, now });

/** The owner allowed us again before the old permission ran out: the same link and location, new keys. */
async function renewed(deps: PosLinkDeps, tx: PoolClient, actor: MerchantActor, link: ConnectionRow, tokens: PosTokens, now: Date): Promise<void> {
  if (link.provider !== "SQUARE" || !noteOf(link.last_error).reconnect) throw new AppError("INVALID_TRANSITION", "This restaurant is already connected to Square", { reason: "ALREADY_LINKED" });
  if (tokens.externalMerchantId !== link.external_merchant_id) throw new AppError("INVALID_TRANSITION", "Sign in to the same Square account as before", { reason: "OTHER_ACCOUNT" });
  const sealed = await seal(deps, tx, link.store_id, actor.userId, tokens, now);
  await tx.query("UPDATE pos_connections SET credentials_secret_ref = $2 WHERE id = $1", [link.id, sealed.id]);
  await dropSecret(tx, link.credentials_secret_ref, now);
  await setNote(tx, link.id, { reconnect: null, refused: null });
  await auditPos(tx, { action: "pos.renewed", storeId: link.store_id, userId: actor.userId, connectionId: link.id, after: { provider: "SQUARE" }, now });
}

export async function finishSquareLink(deps: PosLinkDeps, actor: MerchantActor, i: { readonly code: string; readonly state: string }): Promise<{ store_id: string }> {
  const now = deps.clock.now();
  const { storeId, verifier } = await takeState(deps, actor, i.state, now);
  requireRole(actor, storeId, "OWNER");
  await inSystemTx(deps.pool, (tx) => ownStore(tx, actor, storeId, { needs: "SQUARE" })); // before Square is asked anything (RT-021)
  let tokens;
  try { tokens = await deps.oauth.exchangeCode(i.code, verifier); } catch (thrown) {
    if (!posError(thrown)) throw thrown;
    throw new AppError("PROVIDER_UNAVAILABLE", "Square didn't confirm the connection. Start again.", { reason: "NOT_CONFIRMED" });
  }
  await inSystemTx(deps.pool, async (tx) => {
    await ownStore(tx, actor, storeId, { lock: true, needs: "SQUARE" });
    const before = await linkOfStore(tx, storeId);
    if (before && before.status !== "PENDING") return renewed(deps, tx, actor, before, tokens, now);
    if (before) await dropPending(tx, before, now);
    const sealed = await seal(deps, tx, storeId, actor.userId, tokens, now);
    const id = uuidv7(now.getTime());
    await tx.query(
      `INSERT INTO pos_connections (id, store_id, provider, external_merchant_id, external_location_id, credentials_secret_ref, scopes, capabilities, status, created_at)
       VALUES ($1, $2, 'SQUARE', $3, $4, $5, $6, $7, 'PENDING', $8)`,
      [id, storeId, tokens.externalMerchantId, `unset:${id}`, sealed.id, [...deps.scopes], [...deps.adapter.capabilities()], now]);
    await auditPos(tx, { action: "pos.authorized", storeId, userId: actor.userId, connectionId: id, after: { provider: "SQUARE" }, now });
  });
  return { store_id: storeId };
}
