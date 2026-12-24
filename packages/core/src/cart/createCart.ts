// POST /v1/carts (03 §6). CART-002: a signed-in customer gets their existing OPEN cart for the store; CART-003: at most
// three stores at once, the least recently touched is abandoned. Guests get a fresh cart and a one-time 256-bit token.
import type { CreateCartBody, CreateCartResponse } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { HOUR_MS, type CartDraft } from "@maple/domain";
import type { ClientBase } from "pg";
import { assertPlaceOpen } from "../access/index.ts";
import { reviewerIn } from "../identity/index.ts";
import { loadCart, type CartChannel } from "./cartRows.ts";
import { cartView } from "./cartView.ts";
import { customerDbContext, newToken, tokenHash, type CommerceDeps } from "./deps.ts";
import { loadCartMenu, loadStore, type StoreAudience } from "./storeContext.ts";

export const GUEST_CART_IDLE_MS = 2 * HOUR_MS;
export const GUEST_CART_MAX_MS = 6 * HOUR_MS;
export const USER_CART_TTL_MS = 7 * 24 * HOUR_MS;
const MAX_OPEN_STORES = 3;

export interface CreateCartInput {
  readonly body: CreateCartBody;
  readonly channel: CartChannel;
  /** null = guest. */
  readonly userId: string | null;
}

async function insertCart(tx: ClientBase, row: {
  id: string; storeId: string; userId: string | null; tokenHash: Buffer | null; channel: CartChannel; menuVersionId: string;
  draft: CartDraft; expiresAt: Date; now: Date;
}): Promise<void> {
  await tx.query(
    `INSERT INTO carts (id, store_id, user_id, guest_token_hash, channel, menu_version_id, fulfillment_type, expires_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
    [row.id, row.storeId, row.userId, row.tokenHash, row.channel, row.menuVersionId, row.draft.fulfillment, row.expiresAt, row.now]);
}

/** CART-003: keep at most three OPEN carts per user; abandon the stalest. Never one where friends are choosing (CART-015):
 *  it keeps its place, and the next stalest goes. Returns true when one was replaced. */
async function enforceStoreLimit(tx: ClientBase, userId: string, now: Date): Promise<boolean> {
  const { rows } = await tx.query<{ id: string; has_group: boolean; updated_at: Date }>( // locked in the order claim_guest_cart takes (0064), or two tabs can deadlock
    "SELECT id, cart_runs_group(id, $2) AS has_group, updated_at FROM carts WHERE user_id = $1 AND status = 'OPEN' AND expires_at > $2 ORDER BY id FOR UPDATE", [userId, now]);
  if (rows.length < MAX_OPEN_STORES) return false;
  const stale = rows.filter((r) => !r.has_group).sort((a, b) => a.updated_at.getTime() - b.updated_at.getTime()).slice(0, rows.length - MAX_OPEN_STORES + 1).map((r) => r.id);
  if (stale.length === 0) return false;
  await tx.query("UPDATE carts SET status = 'ABANDONED', updated_at = $2 WHERE id = ANY ($1::uuid[])", [stale, now]);
  return true;
}

const audienceOf = async (tx: ClientBase, userId: string | null, now: Date): Promise<StoreAudience> =>
  userId !== null && await reviewerIn(tx, userId, now) ? "REVIEWER" : "PUBLIC";

export async function createCart(deps: CommerceDeps, input: CreateCartInput): Promise<CreateCartResponse> {
  const now = deps.clock.now();
  const id = uuidv7(now.getTime());
  const actor = input.userId ? { kind: "user" as const, userId: input.userId } : { kind: "guest_cart" as const, cartId: id };
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const store = await loadStore(tx, { slug: input.body.store_slug }, now, await audienceOf(tx, input.userId, now));
    await assertPlaceOpen(tx, store); // EC-242: also when a cart is there already; get_cart still reads that one
    const { menu } = await loadCartMenu(tx, store, now);
    const draft: CartDraft = { lines: [], fulfillment: input.body.fulfillment ?? null, kitchenNote: null };
    if (input.userId) {
      // An expired cart stays OPEN until the job runs; every other call already answers "not found" for it.
      const existing = await tx.query<{ id: string }>(
        "SELECT id FROM carts WHERE user_id = $1 AND store_id = $2 AND status = 'OPEN' AND expires_at > $3 ORDER BY updated_at DESC LIMIT 1",
        [input.userId, store.id, now]);
      const found = existing.rows[0];
      if (found) return { cart: cartView(await loadCart(tx, found.id), store, menu) };
      const replaced = await enforceStoreLimit(tx, input.userId, now);
      await insertCart(tx, {
        id, storeId: store.id, userId: input.userId, tokenHash: null, channel: input.channel, menuVersionId: store.activeMenuVersionId,
        draft, expiresAt: new Date(now.getTime() + USER_CART_TTL_MS), now,
      });
      return { cart: cartView(await loadCart(tx, id), store, menu, replaced ? [{ code: "CART_REPLACED" }] : []) };
    }
    // Guest: the token is returned exactly once and stored only as a purpose-bound HMAC (06 §4, AGENTS §5).
    const token = newToken();
    await insertCart(tx, {
      id, storeId: store.id, userId: null, tokenHash: tokenHash(deps.tokenPepper, "cart", token), channel: input.channel,
      menuVersionId: store.activeMenuVersionId, draft, expiresAt: new Date(now.getTime() + GUEST_CART_IDLE_MS), now,
    });
    return { cart: cartView(await loadCart(tx, id), store, menu), cart_token: token };
  });
}
