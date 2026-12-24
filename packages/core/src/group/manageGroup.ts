// What the organizer changes while friends choose: names, the limit, the time, who is in, and the link (EC-249).
import { type HostedGroup, type HostedGroupWithLink, type ResetGroupLinkBody, type UpdateGroupBody } from "@maple/contracts";
import { withActor } from "@maple/db";
import { groupCartExpiry, groupClosesAt } from "@maple/domain";
import type { PoolClient } from "pg";
import { assertCartLive, customerDbContext, loadCart, loadSellingStore, newToken, tokenHash, type CartRecord, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import { bumpRevision, groupOfCart, membersOf, removeMembers, type GroupRecord } from "./groupRows.ts";
import { assertMayChoose, assertNameFree, groupNotFound, nameOrRefuse } from "./groupRules.ts";
import { groupIsOver, hostedView, storeIfShown } from "./hostedGroup.ts";
import { assertCartOpen, joinUrl } from "./startGroup.ts";

interface Held { readonly tx: PoolClient; readonly cart: CartRecord; readonly group: GroupRecord; readonly now: Date }

/** Locks the organizer's cart, lets `change` work on its group, and answers with the group as it is then. */
async function changing(deps: CommerceDeps, actor: CustomerActor, cartId: string, change: (held: Held) => Promise<void>): Promise<HostedGroup> {
  const now = deps.clock.now();
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const cart = await loadCart(tx, cartId, true);
    assertCartLive(cart, now);
    const group = await groupOfCart(tx, cart.id);
    if (!group || groupIsOver(group, cart, now)) throw groupNotFound();
    assertCartOpen(cart);
    await change({ tx, cart, group, now });
    const store = await storeIfShown(tx, cart.storeId, now); // removing somebody or closing works at a stopped restaurant too
    return hostedView(tx, await loadCart(tx, cart.id), (await groupOfCart(tx, cart.id)) ?? group, store, now);
  });
}

export function updateGroup(deps: CommerceDeps, actor: CustomerActor, cartId: string, body: UpdateGroupBody): Promise<HostedGroup> {
  return changing(deps, actor, cartId, async ({ tx, cart, group, now }) => {
    const name = body.organizer_name === undefined ? group.organizerName : nameOrRefuse(body.organizer_name);
    if (name !== group.organizerName) assertNameFree(name, (await membersOf(tx, cart.id)).map((m) => m.name));
    const again = body.closes_in_minutes;
    if (again !== undefined) await assertMayChoose(tx, await loadSellingStore(tx, cart, now), cart, now); // choosing goes on, or starts again
    const closesAt = again === undefined ? group.closesAt : groupClosesAt(group.startedAt, now, again);
    const closedAt = body.closed ? group.closedAt ?? now : again === undefined ? group.closedAt : null;
    await tx.query(
      "UPDATE group_carts SET organizer_name = $2, limit_cents = $3, closes_at = $4, closed_at = $5, version = version + 1 WHERE cart_id = $1",
      [cart.id, name, body.limit_cents === undefined ? group.limitCents : body.limit_cents, closesAt, closedAt]);
    await tx.query("UPDATE carts SET expires_at = GREATEST(expires_at, $2) WHERE id = $1", [cart.id, groupCartExpiry(group.startedAt, closesAt)]);
  });
}

/** They leave with their dishes and their key stops working. The link itself stays: only a new one keeps them out. */
export function removeGroupMember(deps: CommerceDeps, actor: CustomerActor, cartId: string, memberId: string): Promise<HostedGroup> {
  return changing(deps, actor, cartId, async ({ tx, cart, now }) => {
    const left = await removeMembers(tx, cart.id, { only: memberId }, now);
    if (left.people === 0) throw groupNotFound();
    if (left.dishes > 0) await bumpRevision(tx, cart.id, now);
  });
}

/** EC-249: the old link stops, and so does everybody the organizer did not name. */
export async function resetGroupLink(deps: CommerceDeps, actor: CustomerActor, cartId: string, body: ResetGroupLinkBody): Promise<HostedGroupWithLink> {
  const key = newToken();
  const group = await changing(deps, actor, cartId, async ({ tx, cart, now }) => {
    if ((await removeMembers(tx, cart.id, { allBut: body.keep }, now)).dishes > 0) await bumpRevision(tx, cart.id, now);
    await tx.query("UPDATE group_carts SET join_key_hash = $2, version = version + 1 WHERE cart_id = $1", [cart.id, tokenHash(deps.tokenPepper, "group_join", key)]);
  });
  return { ...group, join_url: joinUrl(deps, cartId, key) };
}
