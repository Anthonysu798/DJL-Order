// What a friend reads: the restaurant, who is in, what everybody is having, their own dishes in full, and whether it was
// ordered. Built from named fields only. Never the address, phone, email, note for the kitchen, the total of the checkout
// or the order's id; and of other people's dishes neither notes nor options, which can say something about their health.
import { type JoinedGroup } from "@maple/contracts";
import { cartSubtotalCents, groupStage, toJsonCents } from "@maple/domain";
import type { PoolClient } from "pg";
import { cartView, loadCartMenu, type CartRecord } from "../cart/index.ts";
import { membersOf, type GroupRecord, type MemberRecord } from "./groupRows.ts";
import { groupNotFound } from "./groupRules.ts";

export interface ShownStore { readonly id: string; readonly slug: string; readonly name: string; readonly timezone: string; readonly activeMenuVersionId: string }

/** Whatever its state is now: somebody who joined still sees their dishes after the restaurant paused or was stopped. */
export async function shownStore(tx: PoolClient, storeId: string): Promise<ShownStore> {
  const { rows } = await tx.query<{ id: string; slug: string; name: string; timezone: string; active_menu_version_id: string | null }>(
    "SELECT id, slug, name, timezone, active_menu_version_id FROM stores WHERE id = $1", [storeId]);
  const r = rows[0];
  if (!r?.active_menu_version_id) throw groupNotFound();
  return { id: r.id, slug: r.slug, name: r.name, timezone: r.timezone, activeMenuVersionId: r.active_menu_version_id };
}

/** The time counts from when the restaurant said yes; before that it is only our guess. */
async function orderOf(tx: PoolClient, cartId: string): Promise<{ status: string; readyAt: Date | null } | null> {
  const { rows } = await tx.query<{ fulfillment_status: string; promised_ready_at: Date | null }>(
    "SELECT fulfillment_status, CASE WHEN accepted_at IS NOT NULL THEN promised_ready_at END AS promised_ready_at FROM orders WHERE cart_id = $1", [cartId]);
  return rows[0] ? { status: rows[0].fulfillment_status, readyAt: rows[0].promised_ready_at } : null;
}

export async function joinedView(tx: PoolClient, cart: CartRecord, group: GroupRecord, me: MemberRecord, now: Date): Promise<JoinedGroup> {
  const store = await shownStore(tx, cart.storeId);
  const { menu } = await loadCartMenu(tx, store, now);
  const order = await orderOf(tx, cart.id);
  const stage = groupStage({ closesAt: group.closesAt, closedAt: group.closedAt, cartStatus: cart.status, cartExpiresAt: cart.expiresAt, orderStatus: order?.status ?? null }, now);
  const lines = cartView(cart, store, menu).lines;
  const ownerOf = (lineId: string) => cart.memberOf.get(lineId) ?? null;
  const items = (member: string | null) => lines.filter((l) => ownerOf(l.line_id) === member).map((l) => ({ name: l.name, quantity: l.quantity }));
  return {
    organizer_name: group.organizerName, store: { slug: store.slug, name: store.name, timezone: store.timezone }, stage, fulfillment: cart.draft.fulfillment,
    closes_at: group.closesAt.toISOString(), limit_cents: group.limitCents, ready_at: stage === "ORDERED" ? order?.readyAt?.toISOString() ?? null : null,
    you: { name: me.name, done: me.done, subtotal_cents: toJsonCents(cartSubtotalCents(menu, cart.draft.lines.filter((l) => ownerOf(l.id) === me.id))) },
    lines: lines.filter((l) => ownerOf(l.line_id) === me.id),
    everyone: [
      { name: group.organizerName, organizer: true, you: false, done: stage !== "OPEN", items: items(null) },
      ...(await membersOf(tx, cart.id)).map((m) => ({ name: m.name, organizer: false, you: m.id === me.id, done: m.done, items: items(m.id) })),
    ],
  };
}
