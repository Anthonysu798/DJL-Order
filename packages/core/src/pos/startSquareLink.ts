// "Connect Square", step 1 (specs/02 §10.3): remember who asks and for which restaurant, and hand out Square's address. The
// state is random, kept as a hash, good once and for 10 minutes; the PKCE verifier never leaves us.
import { AppError } from "@maple/contracts";
import { createHash, randomBytes } from "node:crypto";
import type { MerchantActor } from "../access/index.ts";
import { encryptPii } from "../pii/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { noteOf } from "./connectionRows.ts";
import { linkOfStore, ownStore, requireRecentOwner } from "./ownStore.ts";
import type { PosLinkDeps } from "./posDeps.ts";

export const STATE_TTL_MS = 10 * 60_000;
const MAX_OPEN_STATES = 10;

export const stateHash = (state: string): Buffer => createHash("sha256").update(state, "utf8").digest();

export async function startSquareLink(deps: PosLinkDeps, actor: MerchantActor, storeId: string, i: { readonly recentAuthAt: Date | null; readonly french: boolean }): Promise<{ authorize_url: string }> {
  const now = deps.clock.now();
  requireRecentOwner(actor, storeId, i.recentAuthAt, now);
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  await inSystemTx(deps.pool, async (tx) => {
    await ownStore(tx, actor, storeId, { lock: true, needs: "SQUARE" });
    const link = await linkOfStore(tx, storeId);
    if (link && link.status !== "PENDING" && !noteOf(link.last_error).reconnect) throw new AppError("INVALID_TRANSITION", "This restaurant is already connected to Square", { reason: "ALREADY_LINKED" });
    const open = await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM provider_connect_states WHERE store_id = $1 AND provider = 'SQUARE' AND expires_at > $2", [storeId, now]);
    if ((open.rows[0]?.n ?? 0) >= MAX_OPEN_STATES) throw new AppError("RATE_LIMITED", "Too many attempts. Wait a few minutes.");
    await tx.query(
      "INSERT INTO provider_connect_states (state_hash, store_id, user_id, provider, verifier_enc, expires_at) VALUES ($1, $2, $3, 'SQUARE', $4, $5)",
      [stateHash(state), storeId, actor.userId, encryptPii(deps.piiKey, verifier), new Date(now.getTime() + STATE_TTL_MS)]);
  });
  return { authorize_url: deps.oauth.authorizeUrl({ state, codeChallenge: createHash("sha256").update(verifier).digest("base64url"), french: i.french }) };
}
