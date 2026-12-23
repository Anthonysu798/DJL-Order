// reorder (specs/06 §5.12): a NEW cart from today's menu, never a copy of old prices. Items that are gone or sold out
// are skipped, missing options are dropped, price changes are reported; the agent must quote again before checkout.
import type { CartOperation, PublicMenuResponse, ReorderChange } from "@maple/contracts";
import { withActor } from "@maple/db";
import { createCart, customerDbContext, updateCart, type CartChannel, type CommerceDeps } from "../cart/index.ts";
import { readPublicMenu } from "../catalog/index.ts";
import { itemsOf, type OrderItemRow } from "./customerOrderRows.ts";
import { visibleOrder } from "./orderStatus.ts";

type AddOp = Extract<CartOperation, { op: "add" }>;

interface Plan { readonly ops: AddOp[]; readonly changes: ReorderChange[] }

function currentOption(menu: PublicMenuResponse, groupKey: string | undefined, optionKey: string) {
  const option = menu.groups.find((g) => g.stable_key === groupKey)?.options.find((o) => o.stable_key === optionKey);
  return option?.available ? option : undefined;
}

/** Pure: maps old order lines onto the current menu. Exported for unit tests. */
export function planReorder(items: readonly OrderItemRow[], menu: PublicMenuResponse): Plan {
  const byKey = new Map(menu.categories.flatMap((c) => c.items).map((i) => [i.stable_key, i]));
  const ops: AddOp[] = [];
  const changes: ReorderChange[] = [];
  for (const line of items) {
    const item = byKey.get(line.stable_key);
    if (!item || !item.available) {
      changes.push({ item: line.name, change: "UNAVAILABLE" });
      continue;
    }
    // Snapshots from before 2026-12-21 lack group_key; those options cannot be re-picked safely and are dropped.
    const kept = line.options.filter((o) => currentOption(menu, o.group_key, o.stable_key));
    if (kept.length < line.options.length) {
      changes.push({ item: line.name, change: "OPTION_UNAVAILABLE" });
    } else {
      const now = item.price_cents + kept.reduce((s, o) => s + (currentOption(menu, o.group_key, o.stable_key)?.price_delta_cents ?? 0) * o.quantity, 0);
      if (now !== line.unit_price_cents) changes.push({ item: line.name, change: "PRICE_CHANGED" });
    }
    ops.push({
      op: "add", item_key: line.stable_key, quantity: Math.min(line.quantity, item.max_qty_per_order),
      options: kept.flatMap((o) => (o.group_key ? [{ group_key: o.group_key, option_key: o.stable_key, quantity: o.quantity }] : [])),
      ...(line.special_instructions ? { special_instructions: line.special_instructions.slice(0, 140) } : {}),
      ...(line.for_person ? { for_person: line.for_person.slice(0, 40) } : {}),
    });
  }
  return { ops: ops.slice(0, 20), changes: changes.slice(0, 50) };
}

export async function reorder(
  deps: CommerceDeps, input: { userId: string; orderId: string; channel: CartChannel; idempotencyKey: string; reviewer: boolean },
) {
  const actor = { kind: "user" as const, userId: input.userId };
  const now = deps.clock.now();
  const { slug, items } = await withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const order = await visibleOrder(tx, actor, { orderId: input.orderId }, now);
    return { slug: order.store_slug, items: await itemsOf(tx, [order.id]) };
  });
  const menu = await readPublicMenu(deps, { slug, now, reviewer: input.reviewer });
  const plan = planReorder(items, menu);
  const created = await createCart(deps, { body: { store_slug: slug }, channel: input.channel, userId: input.userId });
  const modes = [...(menu.store.accepts_pickup ? ["PICKUP" as const] : []), ...(menu.store.accepts_delivery ? ["DELIVERY" as const] : [])];
  if (plan.ops.length === 0) return { cart: created.cart, changes: plan.changes, modes };
  const cart = await updateCart(deps, actor, {
    // Bound to the cart revision: a later reorder into the same (changed) open cart is a new request, not a conflict.
    cartId: created.cart.cart_id, idempotencyKey: `${input.idempotencyKey}:r${created.cart.revision}`,
    body: { expected_revision: created.cart.revision, operations: plan.ops },
  });
  return { cart, changes: plan.changes, modes };
}
