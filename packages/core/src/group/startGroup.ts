// Starting a group order (03 CART-015). The organizer turns the cart they hold into a shared one and gets a link once: we
// keep only a hash of its key. Asking again gives the running group without a link, so a repeated call never breaks the
// link that friends already have; a new link is asked for by name. A group whose choosing is over starts afresh: its
// people leave with their dishes.
import { AppError, type HostedGroupWithLink, type StartGroupBody } from "@maple/contracts";
import { withActor } from "@maple/db";
import { groupCartExpiry, groupClosesAt, groupStage } from "@maple/domain";
import {
  assertCartLive, customerDbContext, loadCart, loadSellingStore, newToken, tokenHash, type CartRecord, type CommerceDeps, type CustomerActor,
} from "../cart/index.ts";
import { bumpRevision, groupOfCart, removeMembers } from "./groupRows.ts";
import { assertMayChoose, nameOrRefuse } from "./groupRules.ts";
import { hostedView } from "./hostedGroup.ts";

export function assertCartOpen(cart: CartRecord): void {
  if (cart.status === "CONVERTED") throw new AppError("CART_LOCKED", "This cart was already ordered. A new order needs a new cart.", { status: cart.status, reason: "ORDERED" });
  if (cart.status !== "OPEN") throw new AppError("CART_LOCKED", "This order is already at checkout", { status: cart.status });
}

/** The key rides in the fragment, which browsers send to no server (AGENTS §5). */
export const joinUrl = (deps: Pick<CommerceDeps, "webOrigin">, cartId: string, key: string): string => `${deps.webOrigin}/g/${cartId}#k=${key}`;

/** `newLink`: a running group gets another link; the old one stops and everybody in it stays (EC-249 is resetGroupLink). */
export async function startGroup(deps: CommerceDeps, actor: CustomerActor, cartId: string, body: StartGroupBody, newLink = false): Promise<HostedGroupWithLink> {
  const now = deps.clock.now();
  const name = nameOrRefuse(body.organizer_name);
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const cart = await loadCart(tx, cartId, true);
    assertCartLive(cart, now);
    assertCartOpen(cart);
    const store = await loadSellingStore(tx, cart, now);
    const before = await groupOfCart(tx, cart.id);
    const key = newToken();
    if (before && groupStage({ closesAt: before.closesAt, closedAt: before.closedAt, cartStatus: cart.status, cartExpiresAt: cart.expiresAt, orderStatus: null }, now) === "OPEN") {
      if (newLink) await tx.query("UPDATE group_carts SET join_key_hash = $2, version = version + 1 WHERE cart_id = $1", [cart.id, tokenHash(deps.tokenPepper, "group_join", key)]);
      return { ...(await hostedView(tx, cart, before, store, now)), join_url: newLink ? joinUrl(deps, cart.id, key) : null };
    }
    await assertMayChoose(tx, store, cart, now);
    const closesAt = groupClosesAt(now, now, body.closes_in_minutes);
    if (before && (await removeMembers(tx, cart.id, { allBut: [] }, now)).dishes > 0) await bumpRevision(tx, cart.id, now); // that lunch is over
    await tx.query(
      `INSERT INTO group_carts (cart_id, join_key_hash, organizer_name, limit_cents, closes_at, created_at) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (cart_id) DO UPDATE SET join_key_hash = EXCLUDED.join_key_hash, organizer_name = EXCLUDED.organizer_name, limit_cents = EXCLUDED.limit_cents,
         closes_at = EXCLUDED.closes_at, closed_at = NULL, created_at = EXCLUDED.created_at, version = group_carts.version + 1`,
      [cart.id, tokenHash(deps.tokenPepper, "group_join", key), name, body.limit_cents, closesAt, now]);
    await tx.query("UPDATE carts SET expires_at = GREATEST(expires_at, $2), updated_at = $3 WHERE id = $1", [cart.id, groupCartExpiry(now, closesAt), now]);
    const [saved, group] = [await loadCart(tx, cart.id), await groupOfCart(tx, cart.id)];
    if (!group) throw new Error("group order was not saved");
    return { ...(await hostedView(tx, saved, group, store, now)), join_url: joinUrl(deps, cart.id, key) };
  });
}
