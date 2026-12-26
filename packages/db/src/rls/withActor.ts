// Opens a transaction with the actor's row-level-security context (specs/01 §3.1, specs/00 §5 step 5).
// Values are passed as bind parameters to set_config(..., true): transaction-local and never string-built SQL.
import type { ClientBase, Pool, PoolClient } from "pg";

export interface StoreLimits { readonly merchantIds: readonly string[]; readonly storeIds: readonly string[] }

export interface DbActorContext {
  readonly kind: "customer" | "guest" | "merchant_user" | "anonymous";
  readonly userId?: string;
  readonly merchantIds?: readonly string[];
  /** Merchants of which the actor has only `storeIds` (0068). A merchant not named here is reached with all its stores. */
  readonly storeLimits?: StoreLimits;
  readonly guestCartIds?: readonly string[];
  /** Stable key for idempotency rows, e.g. "user:<id>" or "guest:<cart id>". */
  readonly actorKey?: string;
  /** "STAFF" caps the rights of the user's own membership, for a store tablet (0068). */
  readonly role?: string;
  /** Hex HMAC of the presented session cookie (0013): lets the request read exactly its own session row. */
  readonly sessionHash?: string;
  /** The OTP challenge this request is answering (0013). */
  readonly challengeId?: string;
}

const HEX = /^[0-9a-f]{64}$/;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidList(ids: readonly string[] | undefined, label: string): string {
  for (const id of ids ?? []) if (!UUID.test(id)) throw new Error(`${label} contains a value that is not a UUID`);
  return (ids ?? []).join(",");
}

export async function applyActorContext(client: ClientBase, ctx: DbActorContext): Promise<void> {
  if (ctx.userId !== undefined && !UUID.test(ctx.userId)) throw new Error("userId is not a UUID");
  if (ctx.challengeId !== undefined && !UUID.test(ctx.challengeId)) throw new Error("challengeId is not a UUID");
  if (ctx.sessionHash !== undefined && !HEX.test(ctx.sessionHash)) throw new Error("sessionHash is not a hex SHA-256");
  const settings: Array<[string, string]> = [
    ["app.actor_kind", ctx.kind],
    ["app.user_id", ctx.userId ?? ""],
    ["app.merchant_ids", uuidList(ctx.merchantIds, "merchantIds")],
    ["app.limited_merchant_ids", uuidList(ctx.storeLimits?.merchantIds, "storeLimits.merchantIds")],
    ["app.store_ids", uuidList(ctx.storeLimits?.storeIds, "storeLimits.storeIds")],
    ["app.guest_cart_ids", uuidList(ctx.guestCartIds, "guestCartIds")],
    ["app.actor_key", ctx.actorKey ?? ""],
    ["app.role", ctx.role ?? ""],
    ["app.session_hash", ctx.sessionHash ?? ""],
    ["app.challenge_id", ctx.challengeId ?? ""],
  ];
  for (const [name, value] of settings) await client.query("SELECT set_config($1, $2, true)", [name, value]);
}

/** Runs `fn` in one transaction as the given actor. Commits on success, rolls back on any error. */
export async function withActor<T>(pool: Pool, ctx: DbActorContext, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await applyActorContext(client, ctx);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
