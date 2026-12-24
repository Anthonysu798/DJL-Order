// "Have we seen this phone, email or card before?" (EC-255, EC-256). Every paid order leaves a hash of each, also a guest's, so
// somebody who was here once can't come back as a new friend. Only the hash is kept, only for this question, and it stays
// when an account is deleted (EC-259). Handles the outbox topic growth.order_placed.
import { createHmac } from "node:crypto";
import type { PoolClient } from "pg";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { asProviderError, inSystemTx, type AuthorizedDeps } from "../payments/index.ts";
import { decryptPii } from "../pii/index.ts";
import { lockReferral, refuseReferral } from "./referralRows.ts";
import { termsById } from "./growthDeps.ts";

export interface IdentityJobDeps extends AuthorizedDeps { readonly tokenPepper: Uint8Array }
export type IdentityKind = "PHONE" | "EMAIL" | "CARD";

/** Keyed, so a list of all phone numbers can't be turned into a list of these. Emails already have theirs (users.email_hash). */
export const identityHash = (pepper: Uint8Array, kind: "PHONE" | "CARD", value: string): Buffer => createHmac("sha256", pepper).update(`growth-${kind}:${value}`).digest();

/** Remembers it for the first person who shows it, and says whose it is. That two accounts share one is kept too: nobody who
 *  shares something with either side decides about an invitation (reviewReferral.ts). */
export async function whoseIs(tx: PoolClient, kind: IdentityKind, hash: Buffer, userId: string, now: Date): Promise<string> {
  await tx.query("INSERT INTO growth_identities (kind, hash, user_id, first_at) VALUES ($1, $2, $3, $4) ON CONFLICT (kind, hash) DO NOTHING", [kind, hash, userId, now]);
  const { rows } = await tx.query<{ user_id: string }>("SELECT user_id FROM growth_identities WHERE kind = $1 AND hash = $2", [kind, hash]);
  const owner = rows[0]?.user_id ?? userId;
  if (owner !== userId) await tx.query("INSERT INTO growth_identity_shares (user_id, owner_id, kind, first_at) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [userId, owner, kind, now]);
  return owner;
}

interface Open { id: string; inviter_id: string; friend_id: string; status: string; order_id: string | null }

/**
 * Ends every unpaid invitation this shows to be the same person or somebody who was here before (EC-255, EC-256), however far it
 * has come: the news about an order can arrive after the order counted. On later orders of the friend only the
 * inviter's own phone, email or card matters; borrowing a friend's card for lunch is no second account.
 */
export async function refuseIfSeen(tx: PoolClient, personId: string, owners: readonly string[], now: Date, orderId: string | null = null): Promise<boolean> {
  const others = [...new Set(owners)].filter((o) => o !== personId);
  if (others.length === 0) return false;
  const { rows } = await tx.query<Open>(
    `SELECT id, inviter_id, friend_id, status, order_id FROM referrals WHERE status IN ('JOINED','ORDERED','REVIEW','QUEUED') AND (friend_id = $1 OR (inviter_id = $1 AND friend_id = ANY ($2::uuid[]))) ORDER BY id`, [personId, others]);
  let refused = false;
  for (const o of rows) {
    const same = o.friend_id === personId ? others.includes(o.inviter_id) : true;
    if (!same && o.status !== "JOINED" && o.order_id !== orderId) continue;
    const r = await lockReferral(tx, o.id);
    if (!r || !["JOINED", "ORDERED", "REVIEW", "QUEUED"].includes(r.status)) continue;
    await refuseReferral(tx, r, await termsById(tx, r.terms_id), { reason: same ? "SAME_PERSON" : "SEEN_BEFORE", now });
    refused = true;
  }
  return refused;
}

interface Placed { user_id: string; phone: Buffer | null; email_hash: Buffer | null; own_email_hash: Buffer | null; pi: string; account: string }

/** growth.order_placed {order_id} */
export async function rememberOrder(deps: IdentityJobDeps, row: OutboxRow): Promise<Outcome> {
  const orderId = String(row.payload["order_id"]);
  const { rows } = await deps.pool.query<Placed>(
    `SELECT o.user_id, c.contact_phone_enc AS phone, c.contact_email_hash AS email_hash, u.email_hash AS own_email_hash, p.payment_intent_id AS pi, p.stripe_account_id AS account
     FROM orders o JOIN checkouts c ON c.id = o.checkout_id JOIN payments p ON p.order_id = o.id JOIN users u ON u.id = o.user_id WHERE o.id = $1`, [orderId]);
  const o = rows[0];
  if (!o) return { kind: "DEAD", error: "no such order" };
  let fingerprint: string | undefined;
  try {
    fingerprint = (await deps.payments.retrievePaymentIntent(o.pi, o.account)).cardFingerprint;
  } catch (error) {
    const provider = asProviderError(error);
    if (!provider) throw error;
    if (provider.kind === "UNKNOWN_OUTCOME" || provider.kind === "RATE_LIMITED") return { kind: "RETRY", error: provider.kind };
  }
  const now = deps.clock.now();
  const seen: Array<readonly [IdentityKind, Buffer]> = [];
  if (o.phone) seen.push(["PHONE", identityHash(deps.tokenPepper, "PHONE", decryptPii(deps.piiKey, o.phone))]);
  for (const h of [o.email_hash, o.own_email_hash]) if (h) seen.push(["EMAIL", h]);
  if (fingerprint) seen.push(["CARD", identityHash(deps.tokenPepper, "CARD", fingerprint)]);
  await inSystemTx(deps.pool, async (tx) => {
    const owners: string[] = [];
    for (const [kind, hash] of seen) owners.push(await whoseIs(tx, kind, hash, o.user_id, now));
    await refuseIfSeen(tx, o.user_id, owners, now, orderId);
  });
  return { kind: "DONE" };
}
