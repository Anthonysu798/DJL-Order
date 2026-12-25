// One answer per Idempotency-Key for the staff console's writes (09 §12, AGENTS §5). The same key with the same words
// gets the stored answer back and nothing is done or audited twice; the same key with other words is refused.
// The admin services open their own short transactions on a pool of three connections that ends a transaction left
// idle for ten seconds, so the key cannot sit in one transaction around the work as it does for carts. It is taken and
// committed first, and afterwards either holds the answer or is given back: a refusal (a second step that is due, a
// wrong field, a rule) is never an answer, and the same key may try again. A process that dies in between, or a server
// error after which nobody knows whether the change was committed, leaves a claim that lapses after ADMIN_WRITE_HOLD_MS.
// A repeat after that runs again. It can't pay twice: a refund or a cancellation names the order version it was made
// for, a decision finds the thing decided, and fees and credits have one waiting change (09 §12). Those checks hold for
// a new key as well, which the console sends when the page was reloaded.
import { claimIdempotencyKey, completeIdempotencyKey, IDEMPOTENCY_TTL_MS, releaseIdempotencyKey, type IdempotencyRequest } from "../idempotency/index.ts";
import { inSystemTx } from "../payments/index.ts";
import type { AdminDeps } from "./adminAccess.ts";

/** Longer than any console write runs (statements end after 5 s, the browser gives up after 30 s). */
export const ADMIN_WRITE_HOLD_MS = 2 * 60_000;

export interface AdminWrite {
  readonly userId: string;
  readonly key: string;
  /** What makes two requests the same one: method, path, the caller's role and the body. Stored only as a hash. */
  readonly request: unknown;
  /** Refunds, credits and fees are remembered for 30 days, everything else for a day (01 §3, `idempotency_keys`). */
  readonly money: boolean;
  /** When the request arrived: the same instant for the claim and for what follows it. */
  readonly at: Date;
}

export interface StoredAnswer { readonly status: number; readonly body: unknown }

const rowOf = (w: AdminWrite): IdempotencyRequest => ({
  actorKey: `user:${w.userId}`, operation: "admin.write", key: w.key, request: w.request, now: w.at,
  ttlMs: w.money ? IDEMPOTENCY_TTL_MS.MONEY : IDEMPOTENCY_TTL_MS.DEFAULT,
});

/** The answer an earlier request with this key got, or null: the key is now this request's, go on.
 *  Throws IDEMPOTENCY_CONFLICT for other words under the key, and while the first request is still running. */
export async function claimAdminWrite(deps: Pick<AdminDeps, "pool">, w: AdminWrite): Promise<StoredAnswer | null> {
  return inSystemTx(deps.pool, (tx) => claimIdempotencyKey<unknown>(tx, rowOf(w), ADMIN_WRITE_HOLD_MS));
}

/** After the work: keeps the answer under the key, or with `null` gives the key back because nothing was done. */
export async function settleAdminWrite(deps: Pick<AdminDeps, "pool">, w: AdminWrite, answer: StoredAnswer | null): Promise<void> {
  await inSystemTx(deps.pool, (tx) => (answer ? completeIdempotencyKey(tx, rowOf(w), answer) : releaseIdempotencyKey(tx, rowOf(w))));
}
