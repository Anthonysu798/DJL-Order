// The organizer's view of a group order: who is in, who is done, and whose dish sold out (EC-248).
import { AppError, type CartGroupState, type HostedGroup } from "@maple/contracts";
import { withActor } from "@maple/db";
import { GROUP_MAX_MS, GROUP_PAY_MS, groupStage, unavailableLineIds } from "@maple/domain";
import type { PoolClient } from "pg";
import { customerDbContext, loadCart, loadCartMenu, loadStore, type CartRecord, type CommerceDeps, type CustomerActor, type StoreFacts } from "../cart/index.ts";
import { groupOfCart, membersOf, type GroupRecord } from "./groupRows.ts";
import { groupsOn } from "./groupRules.ts";

/** A signed-in person keeps one cart per restaurant for days (CART-002), so yesterday's group must not block today's.
 *  A guest's cart ends with its group. */
export const groupIsOver = (group: GroupRecord, cart: Pick<CartRecord, "userId">, now: Date): boolean =>
  cart.userId !== null && group.startedAt.getTime() + GROUP_MAX_MS - GROUP_PAY_MS <= now.getTime();

export async function hostedView(tx: PoolClient, cart: CartRecord, group: GroupRecord, store: StoreFacts | null, now: Date): Promise<HostedGroup> {
  const out = store ? unavailableLineIds((await loadCartMenu(tx, store, now)).menu, cart.draft.lines) : new Set<string>();
  const people = (await membersOf(tx, cart.id)).map((m) => {
    const lines = cart.draft.lines.filter((l) => cart.memberOf.get(l.id) === m.id);
    return { member_id: m.id, name: m.name, done: m.done, item_count: lines.reduce((n, l) => n + l.qty, 0), sold_out: lines.some((l) => out.has(l.id)) };
  });
  const stage = groupStage({ closesAt: group.closesAt, closedAt: group.closedAt, cartStatus: cart.status, cartExpiresAt: cart.expiresAt, orderStatus: null }, now);
  return {
    cart_id: cart.id, cart_revision: cart.revision, organizer_name: group.organizerName, limit_cents: group.limitCents,
    closes_at: group.closesAt.toISOString(), timezone: store?.timezone ?? "America/Toronto", state: stage === "OPEN" ? "OPEN" : "CLOSED", people,
  };
}

/** A restaurant that left the site still has its cart and its group; only choosing stopped. */
export async function storeIfShown(tx: PoolClient, storeId: string, now: Date): Promise<StoreFacts | null> {
  try {
    return await loadStore(tx, { id: storeId }, now, "ANY");
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

/** Whether this cart has a group, and whether it could have one. */
export async function getCartGroup(deps: CommerceDeps, actor: CustomerActor, cartId: string): Promise<CartGroupState> {
  const now = deps.clock.now();
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const cart = await loadCart(tx, cartId);
    const store = await storeIfShown(tx, cart.storeId, now);
    const group = await groupOfCart(tx, cart.id);
    return {
      offered: store !== null && await groupsOn(tx, store),
      group: group && !groupIsOver(group, cart, now) ? await hostedView(tx, cart, group, store, now) : null,
    };
  });
}
